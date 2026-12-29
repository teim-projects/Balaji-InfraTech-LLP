import datetime
from collections import defaultdict
from django.db.models import Q
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticatedOrReadOnly
from rest_framework.response import Response
from rest_framework_simplejwt.authentication import JWTAuthentication

from .models import (
    AttendanceBatch,
    AttendanceRecord,
    Company,
    CompanySalaryCategory,
    CompanySalaryComponent,
    CompanyStatutoryRule,
    Employee_detail,
    EmployeeSalaryStructure,
)
from .attendance_engine import validate_attendance_template_columns
from .compliance_engine import validate_compliance_template
from .wagesheet_engine import (
    ANANTAPUR_DUTY_WAGESHEET_COLUMNS,
    auto_map_wagesheet_columns,
    evaluate_wagesheet_row,
    validate_wagesheet_template_columns,
)
from .statutory_engine import FormulaValidationError


MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def _get_filters(request):
    comp_param = request.query_params.get("company")
    company_id = None if (not comp_param or comp_param == "all") else int(comp_param)
    payroll_month = (request.query_params.get("payroll_month") or datetime.date.today().strftime("%Y-%m")).strip()
    year_param = request.query_params.get("year")
    year = int(year_param) if (year_param and str(year_param).isdigit()) else int(payroll_month[:4])
    period_start = request.query_params.get("period_start") or None
    period_end = request.query_params.get("period_end") or None
    return company_id, payroll_month, year, period_start, period_end


def _compute_company_wagesheet_aggregates(company, payroll_month):
    """
    Evaluate authoritative wage sheet metrics for a company & month using
    the company's configured Wage Sheet Template (or Anantapur reference fallback).
    """
    raw_tpl = company.wagesheet_template if isinstance(company.wagesheet_template, list) and company.wagesheet_template else ANANTAPUR_DUTY_WAGESHEET_COLUMNS
    columns = auto_map_wagesheet_columns(raw_tpl)

    formulas = company.formulas if isinstance(company.formulas, dict) else {}
    ws_f = formulas.get("wage_sheet") if isinstance(formulas.get("wage_sheet"), dict) else {}
    att_f = formulas.get("attendance") if isinstance(formulas.get("attendance"), dict) else {}
    policy = {
        "standard_hours": float(att_f.get("standard_hours") or 8.0),
        "canteen_rate": float(ws_f.get("canteen_deduction_day") or 15.0),
        "ot_day_divisor": float(att_f.get("ot_day_divisor") or 26.0),
    }
    company_cfg = {
        "pf_employer_pct": float(company.pf if company.pf is not None else 13.0),
        "esic_employer_pct": float(company.esic if company.esic is not None else 3.25),
        "lwf_employer_amt": float(company.lwf if company.lwf is not None else 75.0),
        "uniform_charge": float(company.uniform_charge if company.uniform_charge is not None else 300.0),
        "admin_charge_pct": float(company.admin_charge if company.admin_charge is not None else 7.0),
        **policy,
    }
    stat_rules = {
        r.code: r
        for r in CompanyStatutoryRule.objects.filter(company=company, category__isnull=True, is_enabled=True)
    }
    statutory_cfg = {
        "employee_pf_pct": float(stat_rules["employee_pf"].percentage) if "employee_pf" in stat_rules else 12.0,
        "employer_pf_pct": float(stat_rules["employer_pf"].percentage) if "employer_pf" in stat_rules else company_cfg["pf_employer_pct"],
        "employee_esic_pct": float(stat_rules["employee_esic"].percentage) if "employee_esic" in stat_rules else 0.75,
        "employer_esic_pct": float(stat_rules["employer_esic"].percentage) if "employer_esic" in stat_rules else company_cfg["esic_employer_pct"],
        "pf_wage_ceiling": float(stat_rules["employee_pf"].wage_ceiling or 15000.0) if "employee_pf" in stat_rules else 15000.0,
        "esic_wage_ceiling": float(stat_rules["employee_esic"].wage_ceiling or 21000.0) if "employee_esic" in stat_rules else 21000.0,
        "employee_lwf_amt": float(stat_rules["employee_lwf"].fixed_amount or 0.0) if "employee_lwf" in stat_rules else 0.0,
        "employer_lwf_amt": float(stat_rules["employer_lwf"].fixed_amount or company_cfg["lwf_employer_amt"]) if "employer_lwf" in stat_rules else company_cfg["lwf_employer_amt"],
        "professional_tax_amt": float(stat_rules["professional_tax"].fixed_amount or 0.0) if "professional_tax" in stat_rules else 0.0,
    }

    att_qs = AttendanceRecord.objects.filter(
        company=company, attendance_date__startswith=payroll_month
    ).select_related("employee")
    batch = AttendanceBatch.objects.filter(company=company, payroll_month=payroll_month).first()

    emps_by_code = {
        (e.balaji_emp_code or "").strip().upper(): e
        for e in Employee_detail.objects.filter(company=company, is_deleted=False)
        if e.balaji_emp_code
    }

    totals = {
        "processed": 0,
        "gross_salary": 0.0,
        "actual_salary": 0.0,
        "earned_gross": 0.0,
        "total_deductions": 0.0,
        "net_duty_salary": 0.0,
        "net_ot_salary": 0.0,
        "net_payable": 0.0,
        "employer_pf": 0.0,
        "employer_esic": 0.0,
        "employer_lwf": 0.0,
        "employer_uniform": 0.0,
        "employee_pf": 0.0,
        "employee_esic": 0.0,
        "employee_lwf": 0.0,
        "canteen": 0.0,
        "prof_tax": 0.0,
        "other_deductions": 0.0,
        "employer_ctc": 0.0,
        "service_charges": 0.0,
        "total_bill_amount": 0.0,
        "errors": 0,
        "by_category": defaultdict(float),
        "status": batch.status if batch else ("draft" if att_qs.exists() else "not_generated"),
    }

    seen_emp = set()
    for att in att_qs:
        emp = att.employee or emps_by_code.get((att.emp_code or "").strip().upper())
        emp_key = emp.id if emp else (att.emp_code or att.emp_name or att.id)
        if emp_key in seen_emp:
            continue
        seen_emp.add(emp_key)

        emp_data = {
            "employee_code": (emp.balaji_emp_code if emp else att.emp_code) or "",
            "employee_name": (emp.name if emp else att.emp_name) or "",
            "category": (emp.category if emp else "Unassigned") or "Unassigned",
        }
        sal_struct = EmployeeSalaryStructure.objects.filter(employee=emp, is_current=True).first() if emp else None
        if sal_struct and isinstance(sal_struct.components_snapshot, dict) and sal_struct.components_snapshot:
            snap = sal_struct.components_snapshot
            salary_data = {
                "calculation_days": sal_struct.calculation_days or 27,
                "basic": float(snap.get("basic") or (emp.basic if emp else 0)),
                "da": float(snap.get("da") or 0),
                "cca_site_allowance": float(snap.get("cca_site_allowance") or (emp.cca_site_allowance if emp else 0)),
                "hra": float(snap.get("hra") or 0),
                "bonus": float(snap.get("bonus") or 0),
                "leave_encashment": float(snap.get("leave_encashment") or 0),
                "transport": float(snap.get("transport") or 0),
                "uniform_shoes": float(snap.get("uniform_shoes") or 300),
            }
        elif emp:
            salary_data = {
                "calculation_days": emp.calculation_days or 27,
                "basic": float(emp.basic or 0),
                "da": 0.0,
                "cca_site_allowance": float(emp.cca_site_allowance or 0),
                "hra": float(emp.hra or 0),
                "bonus": float(emp.bonus or 0),
                "leave_encashment": float(emp.leave_encashment or 0),
                "transport": float(emp.transport or 0),
                "uniform_shoes": float(emp.uniform_shoes or 300),
            }
        else:
            salary_data = {"calculation_days": 27, "basic": 0.0, "da": 0.0, "cca_site_allowance": 0.0}

        att_vals = att.values if isinstance(att.values, dict) else {}
        paid_days = float(att_vals.get("paid_days") or att.mandays or 0)
        actual_days = float(att_vals.get("actual_days") or salary_data["calculation_days"] or 27)
        ot_hours = float(att_vals.get("ot_hours") or att.ot or 0)
        att_data = {
            **att_vals,
            "actual_days": actual_days,
            "paid_days": paid_days,
            "ot_hours": ot_hours,
            "total_additional_deductions": float(att_vals.get("total_deduction") or att.total_deduction or 0),
        }

        vals, warns = evaluate_wagesheet_row(
            columns=ANANTAPUR_DUTY_WAGESHEET_COLUMNS if not company.wagesheet_template else columns,
            emp_data=emp_data,
            salary_data=salary_data,
            att_data=att_data,
            company_cfg=company_cfg,
            statutory_cfg=statutory_cfg,
        )
        # Also compute baseline Anantapur metrics if custom template omitted summary keys
        if "gross_pay" not in vals or "net_pay" not in vals:
            base_vals, _ = evaluate_wagesheet_row(
                columns=ANANTAPUR_DUTY_WAGESHEET_COLUMNS,
                emp_data=emp_data,
                salary_data=salary_data,
                att_data=att_data,
                company_cfg=company_cfg,
                statutory_cfg=statutory_cfg,
            )
            for k, v in base_vals.items():
                vals.setdefault(k, v)

        totals["processed"] += 1
        totals["errors"] += len(warns)
        totals["actual_salary"] += float(vals.get("actual_gross_salary") or salary_data["basic"] + salary_data["da"] + salary_data["cca_site_allowance"])
        totals["earned_gross"] += float(vals.get("earned_gross_salary") or 0)
        gross_p = float(vals.get("gross_pay") or vals.get("gross_earning") or vals.get("earned_gross_salary") or 0)
        totals["gross_salary"] += gross_p
        ot_p = float(vals.get("ot_payable") or 0)
        ded_p = float(vals.get("total_deductions") or 0)
        net_p = float(vals.get("net_pay") or vals.get("net_salary") or max(0.0, gross_p + ot_p - ded_p))

        totals["net_ot_salary"] += ot_p
        totals["net_duty_salary"] += max(0.0, net_p - ot_p)
        totals["net_payable"] += net_p
        totals["total_deductions"] += ded_p
        totals["employer_pf"] += float(vals.get("er_pf") or 0)
        totals["employer_esic"] += float(vals.get("er_esic") or 0)
        totals["employer_lwf"] += float(vals.get("er_lwf") or 0)
        totals["employer_uniform"] += float(vals.get("er_uniform") or 0)
        totals["employee_pf"] += float(vals.get("ee_pf") or 0)
        totals["employee_esic"] += float(vals.get("ee_esic") or 0)
        totals["employee_lwf"] += float(vals.get("ee_lwf") or 0)
        totals["canteen"] += float(vals.get("canteen_charges") or 0)
        totals["prof_tax"] += float(vals.get("prof_tax") or 0)
        totals["other_deductions"] += float(vals.get("total_additional_deductions") or 0)
        totals["employer_ctc"] += float(vals.get("billing_ctc") or 0)
        totals["service_charges"] += float(vals.get("service_charges") or 0)
        totals["total_bill_amount"] += float(vals.get("total_bill_amount") or 0)
        totals["by_category"][emp_data["category"]] += gross_p

    return totals


class DashboardAnalyticsViewSet(viewsets.ViewSet):
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticatedOrReadOnly]

    @action(detail=False, methods=["get"], url_path="overview")
    def overview(self, request):
        company_id, payroll_month, year, _, _ = _get_filters(request)
        companies_qs = Company.objects.filter(is_active=True).order_by("name")
        if company_id:
            companies_qs = companies_qs.filter(id=company_id)
        companies = list(companies_qs)

        emp_qs = Employee_detail.objects.filter(is_deleted=False)
        if company_id:
            emp_qs = emp_qs.filter(company_id=company_id)
        employees = list(emp_qs)

        # Designation & Skill breakdown + UAN/Action Required counts
        desig_counts = defaultdict(int)
        skill_counts = defaultdict(int)
        joining_months = [0] * 12
        uan_registered = 0
        missing_uan = 0
        missing_esic = 0
        missing_bank = 0
        missing_salary_config = 0

        company_cats_map = defaultdict(set)
        for c_id, c_name in CompanySalaryCategory.objects.filter(is_active=True).values_list("company_id", "name"):
            company_cats_map[c_id].add(c_name.strip().lower())

        for e in employees:
            desig = (e.designation or "Unassigned").strip() or "Unassigned"
            desig_counts[desig] += 1
            cat = (e.category or "Unassigned").strip() or "Unassigned"
            skill_counts[cat] += 1

            if e.doj and e.doj.year == year:
                joining_months[e.doj.month - 1] += 1

            uan = str(e.uan_no or "").strip()
            if uan and uan not in ("-", "—"):
                uan_registered += 1
            else:
                missing_uan += 1

            esic = str(e.esic_no or "").strip()
            if not esic or esic in ("-", "—"):
                missing_esic += 1

            if not (e.account_no and str(e.account_no).strip()):
                missing_bank += 1

            if e.company_id and not company_cats_map.get(e.company_id):
                missing_salary_config += 1

        # Group minor designations into Others (top 6 + Others)
        sorted_desigs = sorted(desig_counts.items(), key=lambda x: x[1], reverse=True)
        top_desigs = [{"name": k, "count": v} for k, v in sorted_desigs[:6]]
        if len(sorted_desigs) > 6:
            others_sum = sum(v for _, v in sorted_desigs[6:])
            top_desigs.append({"name": "Others", "count": others_sum})

        skill_distribution = [{"name": k, "count": v} for k, v in sorted(skill_counts.items(), key=lambda x: x[1], reverse=True)]

        # Attendance coverage & Wage Sheet totals for selected month
        att_qs = AttendanceRecord.objects.filter(attendance_date__startswith=payroll_month)
        if company_id:
            att_qs = att_qs.filter(company_id=company_id)

        recorded_emp_keys = set()
        for a in att_qs.values("company_id", "employee_id", "emp_code", "emp_name"):
            key = a["employee_id"] or f"{a['company_id']}_{(a['emp_code'] or a['emp_name'] or '').strip().upper()}"
            recorded_emp_keys.add(key)

        total_employees = len(employees)
        employees_with_attendance = min(len(recorded_emp_keys), total_employees) if total_employees > 0 else len(recorded_emp_keys)
        pending_attendance = max(0, total_employees - employees_with_attendance)

        # Company-wise Payroll Expenses & Pending items
        gross_salary_total = 0.0
        net_salary_total = 0.0
        generated_wage_sheets = 0
        pending_attendance_approvals = 0
        pending_wage_sheet_generation = 0
        formula_validation_errors = 0
        company_expenses = []

        for comp in companies:
            agg = _compute_company_wagesheet_aggregates(comp, payroll_month)
            if agg["processed"] > 0:
                generated_wage_sheets += 1
            else:
                pending_wage_sheet_generation += 1

            batch = AttendanceBatch.objects.filter(company=comp, payroll_month=payroll_month).first()
            if batch and batch.status in ("draft", "submitted"):
                pending_attendance_approvals += 1

            try:
                if comp.wagesheet_template:
                    validate_wagesheet_template_columns(auto_map_wagesheet_columns(comp.wagesheet_template))
            except FormulaValidationError:
                formula_validation_errors += 1

            gross_salary_total += agg["gross_salary"]
            net_salary_total += agg["net_payable"]
            company_expenses.append({
                "company_id": comp.id,
                "company_name": comp.name,
                "gross_salary": round(agg["gross_salary"], 2),
                "net_salary": round(agg["net_payable"], 2),
                "employer_cost": round(agg["employer_ctc"], 2),
            })

        # Monthly Payroll Trends for selected year
        monthly_trends = []
        for m_idx in range(1, 13):
            ym = f"{year}-{m_idx:02d}"
            m_gross = 0.0
            m_net = 0.0
            has_rec = AttendanceRecord.objects.filter(attendance_date__startswith=ym)
            if company_id:
                has_rec = has_rec.filter(company_id=company_id)
            if has_rec.exists():
                for comp in companies:
                    m_agg = _compute_company_wagesheet_aggregates(comp, ym)
                    m_gross += m_agg["gross_salary"]
                    m_net += m_agg["net_payable"]
            monthly_trends.append({
                "month": MONTH_NAMES[m_idx - 1],
                "ym": ym,
                "gross_salary": round(m_gross, 2),
                "net_salary": round(m_net, 2),
            })

        uan_rate = round((uan_registered / total_employees) * 100, 1) if total_employees > 0 else 0.0

        return Response({
            "filters": {"company": company_id or "all", "payroll_month": payroll_month, "year": year},
            "companies_list": [{"id": c.id, "name": c.name} for c in Company.objects.filter(is_active=True).order_by("name")],
            "kpis": {
                "total_companies": len(companies),
                "total_employees": total_employees,
                "employees_with_attendance": employees_with_attendance,
                "pending_attendance": pending_attendance,
                "generated_wage_sheets": generated_wage_sheets,
                "gross_salary": round(gross_salary_total, 2),
                "net_salary_payable": round(net_salary_total, 2),
                "pending_uan_records": missing_uan,
            },
            "charts": {
                "monthly_payroll_trends": monthly_trends,
                "employees_by_designation": top_desigs,
                "designation_details": [{"name": k, "count": v} for k, v in sorted_desigs],
                "employees_by_skill_level": skill_distribution,
                "company_wise_payroll_expenses": company_expenses,
                "employee_joining_trends": [{"month": MONTH_NAMES[i], "count": joining_months[i]} for i in range(12)],
                "uan_registration_status": {
                    "registered": uan_registered,
                    "pending": missing_uan,
                    "rate_pct": uan_rate,
                },
            },
            "action_required": [
                {"key": "missing_uan", "label": "Missing UAN", "count": missing_uan, "route": "/employees"},
                {"key": "missing_esic", "label": "Missing ESIC Details", "count": missing_esic, "route": "/employees"},
                {"key": "missing_bank", "label": "Missing Bank Details", "count": missing_bank, "route": "/employees"},
                {"key": "missing_salary_config", "label": "Missing Salary Config", "count": missing_salary_config, "route": "/companies"},
                {"key": "pending_attendance_approvals", "label": "Pending Attendance Approvals", "count": pending_attendance_approvals, "route": "/attendance"},
                {"key": "pending_wage_sheets", "label": "Pending Wage Sheet Gen.", "count": pending_wage_sheet_generation, "route": "/wage-sheet"},
                {"key": "formula_errors", "label": "Wage Formula Errors", "count": formula_validation_errors, "route": "/companies"},
            ],
        })

    @action(detail=False, methods=["get"], url_path="attendance")
    def attendance(self, request):
        company_id, payroll_month, year, _, _ = _get_filters(request)
        companies_qs = Company.objects.filter(is_active=True).order_by("name")
        if company_id:
            companies_qs = companies_qs.filter(id=company_id)
        companies = list(companies_qs)

        emp_qs = Employee_detail.objects.filter(is_deleted=False)
        if company_id:
            emp_qs = emp_qs.filter(company_id=company_id)
        total_eligible = emp_qs.count()

        att_qs = AttendanceRecord.objects.filter(attendance_date__startswith=payroll_month).select_related("employee", "company")
        if company_id:
            att_qs = att_qs.filter(company_id=company_id)

        unique_emp_keys = set()
        total_paid_days = 0.0
        total_regular_hours = 0.0
        total_ot_hours = 0.0
        employees_with_ot = 0
        total_deductions = 0.0
        ded_breakdown = defaultdict(float)
        paid_days_buckets = {"0": 0, "1-10": 0, "11-20": 0, "21-26": 0, "27+": 0}
        cat_attendance = defaultdict(lambda: {"employees": 0, "paid_days": 0.0})

        for r in att_qs:
            key = r.employee_id or f"{r.company_id}_{(r.emp_code or r.emp_name or r.id)}"
            if key in unique_emp_keys:
                continue
            unique_emp_keys.add(key)

            vals = r.values if isinstance(r.values, dict) else {}
            pd = float(vals.get("paid_days") or r.mandays or 0)
            ot = float(vals.get("ot_hours") or r.ot or 0)
            reg_hrs = float(vals.get("regular_paid_hours") or (pd * 8.0))
            tot_ded = float(vals.get("total_deduction") or r.total_deduction or 0)

            total_paid_days += pd
            total_regular_hours += reg_hrs
            total_ot_hours += ot
            if ot > 0:
                employees_with_ot += 1
            total_deductions += tot_ded

            ded_breakdown["Other"] += float(vals.get("other_deduction") or r.deduction_other or 0)
            ded_breakdown["Shoes & T-Shirt"] += float(vals.get("shoes_deduction") or r.deduction_shows_tshirt or 0)
            ded_breakdown["Rashan"] += float(vals.get("rashan") or r.deduction_rashan or 0)
            ded_breakdown["Room Rent"] += float(vals.get("room_rent") or r.deduction_room_rent or 0)
            ded_breakdown["Light Bill"] += float(vals.get("light_bill") or r.deduction_light_bill or 0)
            ded_breakdown["LPG"] += float(vals.get("lpg") or r.deduction_lpg or 0)

            if pd == 0:
                paid_days_buckets["0"] += 1
            elif pd <= 10:
                paid_days_buckets["1-10"] += 1
            elif pd <= 20:
                paid_days_buckets["11-20"] += 1
            elif pd <= 26:
                paid_days_buckets["21-26"] += 1
            else:
                paid_days_buckets["27+"] += 1

            cat_name = (r.employee.category if r.employee else None) or "Unassigned"
            cat_attendance[cat_name]["employees"] += 1
            cat_attendance[cat_name]["paid_days"] += pd

        recorded_count = len(unique_emp_keys)
        missing_count = max(0, total_eligible - recorded_count)
        completion_pct = round((recorded_count / total_eligible) * 100, 1) if total_eligible > 0 else 0.0
        avg_paid_days = round(total_paid_days / recorded_count, 2) if recorded_count > 0 else 0.0

        # Company-wise summary & approval status
        company_rows = []
        approval_counts = {"draft": 0, "submitted": 0, "approved": 0, "locked": 0}
        pending_approvals = 0
        approved_records = 0

        for comp in companies:
            c_elig = Employee_detail.objects.filter(company=comp, is_deleted=False).count()
            c_att = AttendanceRecord.objects.filter(company=comp, attendance_date__startswith=payroll_month)
            c_keys = set()
            c_pd = 0.0
            c_ot = 0.0
            c_reg_hrs = 0.0
            c_ded = 0.0
            for ar in c_att:
                ak = ar.employee_id or (ar.emp_code or ar.emp_name or ar.id)
                if ak in c_keys:
                    continue
                c_keys.add(ak)
                v = ar.values if isinstance(ar.values, dict) else {}
                pd_v = float(v.get("paid_days") or ar.mandays or 0)
                ot_v = float(v.get("ot_hours") or ar.ot or 0)
                c_pd += pd_v
                c_ot += ot_v
                c_reg_hrs += float(v.get("regular_paid_hours") or (pd_v * 8.0))
                c_ded += float(v.get("total_deduction") or ar.total_deduction or 0)

            batch = AttendanceBatch.objects.filter(company=comp, payroll_month=payroll_month).first()
            b_status = batch.status if batch else ("draft" if len(c_keys) > 0 else "not_started")
            if b_status in approval_counts:
                approval_counts[b_status] += 1
            if b_status in ("draft", "submitted"):
                pending_approvals += len(c_keys)
            elif b_status in ("approved", "locked"):
                approved_records += len(c_keys)

            c_rec_cnt = len(c_keys)
            company_rows.append({
                "company_id": comp.id,
                "company_name": comp.name,
                "address": comp.address or "",
                "eligible_employees": c_elig,
                "recorded_employees": c_rec_cnt,
                "missing_attendance": max(0, c_elig - c_rec_cnt),
                "completion_pct": round((c_rec_cnt / c_elig) * 100, 1) if c_elig > 0 else 0.0,
                "total_paid_days": round(c_pd, 2),
                "total_regular_hours": round(c_reg_hrs, 2),
                "total_ot_hours": round(c_ot, 2),
                "total_additional_deductions": round(c_ded, 2),
                "approval_status": b_status,
            })

        # Monthly trends for year
        monthly_trends = []
        for m_idx in range(1, 13):
            ym = f"{year}-{m_idx:02d}"
            m_qs = AttendanceRecord.objects.filter(attendance_date__startswith=ym)
            if company_id:
                m_qs = m_qs.filter(company_id=company_id)
            m_pd = 0.0
            m_ot = 0.0
            m_emps = set()
            for r in m_qs.values("employee_id", "emp_code", "mandays", "ot", "values"):
                m_emps.add(r["employee_id"] or r["emp_code"])
                v = r["values"] if isinstance(r["values"], dict) else {}
                m_pd += float(v.get("paid_days") or r["mandays"] or 0)
                m_ot += float(v.get("ot_hours") or r["ot"] or 0)
            monthly_trends.append({
                "month": MONTH_NAMES[m_idx - 1],
                "paid_days": round(m_pd, 2),
                "ot_hours": round(m_ot, 2),
                "recorded_employees": len(m_emps),
            })

        return Response({
            "kpis": {
                "eligible_employees": total_eligible,
                "recorded_employees": recorded_count,
                "missing_attendance": missing_count,
                "attendance_completion_pct": completion_pct,
                "total_paid_days": round(total_paid_days, 2),
                "avg_paid_days": avg_paid_days,
                "total_regular_hours": round(total_regular_hours, 2),
                "total_ot_hours": round(total_ot_hours, 2),
                "employees_with_ot": employees_with_ot,
                "total_additional_deductions": round(total_deductions, 2),
                "pending_approvals": pending_approvals,
                "approved_records": approved_records,
                "validation_issues": 0,
            },
            "charts": {
                "company_completion": company_rows,
                "monthly_attendance_trends": monthly_trends,
                "paid_days_distribution": [{"bucket": k, "count": v} for k, v in paid_days_buckets.items()],
                "ot_split": {"with_ot": employees_with_ot, "without_ot": max(0, recorded_count - employees_with_ot)},
                "approval_status": [{"status": k, "count": v} for k, v in approval_counts.items()],
                "deduction_breakdown": [{"label": k, "amount": round(v, 2)} for k, v in ded_breakdown.items()],
                "category_attendance": [
                    {"category": k, "employees": v["employees"], "paid_days": round(v["paid_days"], 2)}
                    for k, v in cat_attendance.items()
                ],
            },
            "table": company_rows,
        })

    @action(detail=False, methods=["get"], url_path="wage-sheet")
    def wage_sheet(self, request):
        company_id, payroll_month, year, _, _ = _get_filters(request)
        companies_qs = Company.objects.filter(is_active=True).order_by("name")
        if company_id:
            companies_qs = companies_qs.filter(id=company_id)
        companies = list(companies_qs)

        emp_qs = Employee_detail.objects.filter(is_deleted=False)
        if company_id:
            emp_qs = emp_qs.filter(company_id=company_id)
        eligible_employees = emp_qs.count()

        kpis = {
            "eligible_employees": eligible_employees,
            "employees_processed": 0,
            "pending_generation": 0,
            "draft_sheets": 0,
            "finalized_sheets": 0,
            "total_earned_gross": 0.0,
            "total_employee_deductions": 0.0,
            "net_duty_salary": 0.0,
            "net_ot_salary": 0.0,
            "total_net_payable": 0.0,
            "employer_contributions": 0.0,
            "employer_ctc": 0.0,
            "calculation_errors": 0,
        }

        company_table = []
        cat_salary = defaultdict(float)
        pf_ee = 0.0
        pf_er = 0.0
        esic_ee = 0.0
        esic_er = 0.0
        er_lwf = 0.0
        er_uni = 0.0
        ded_totals = defaultdict(float)
        actual_vs_earned = []

        for comp in companies:
            c_elig = Employee_detail.objects.filter(company=comp, is_deleted=False).count()
            agg = _compute_company_wagesheet_aggregates(comp, payroll_month)
            kpis["employees_processed"] += agg["processed"]
            kpis["total_earned_gross"] += agg["gross_salary"]
            kpis["total_employee_deductions"] += agg["total_deductions"]
            kpis["net_duty_salary"] += agg["net_duty_salary"]
            kpis["net_ot_salary"] += agg["net_ot_salary"]
            kpis["total_net_payable"] += agg["net_payable"]
            er_contrib = agg["employer_pf"] + agg["employer_esic"] + agg["employer_lwf"] + agg["employer_uniform"]
            kpis["employer_contributions"] += er_contrib
            kpis["employer_ctc"] += agg["employer_ctc"]
            kpis["calculation_errors"] += agg["errors"]

            if agg["status"] in ("approved", "locked"):
                kpis["finalized_sheets"] += 1
            elif agg["processed"] > 0:
                kpis["draft_sheets"] += 1

            pf_ee += agg["employee_pf"]
            pf_er += agg["employer_pf"]
            esic_ee += agg["employee_esic"]
            esic_er += agg["employer_esic"]
            er_lwf += agg["employer_lwf"]
            er_uni += agg["employer_uniform"]

            ded_totals["PF"] += agg["employee_pf"]
            ded_totals["ESIC"] += agg["employee_esic"]
            ded_totals["LWF"] += agg["employee_lwf"]
            ded_totals["Canteen"] += agg["canteen"]
            ded_totals["Prof. Tax"] += agg["prof_tax"]
            ded_totals["Other"] += agg["other_deductions"]

            for cat_k, cat_v in agg["by_category"].items():
                cat_salary[cat_k] += cat_v

            actual_vs_earned.append({
                "company_name": comp.name,
                "actual_salary": round(agg["actual_salary"], 2),
                "earned_salary": round(agg["earned_gross"], 2),
            })

            company_table.append({
                "company_id": comp.id,
                "company_name": comp.name,
                "address": comp.address or "",
                "eligible_employees": c_elig,
                "employees_processed": agg["processed"],
                "pending_employees": max(0, c_elig - agg["processed"]),
                "gross_salary": round(agg["gross_salary"], 2),
                "total_deductions": round(agg["total_deductions"], 2),
                "net_duty_salary": round(agg["net_duty_salary"], 2),
                "net_ot_salary": round(agg["net_ot_salary"], 2),
                "combined_net_payable": round(agg["net_payable"], 2),
                "employer_ctc": round(agg["employer_ctc"], 2),
                "status": agg["status"],
            })

        kpis["pending_generation"] = max(0, eligible_employees - kpis["employees_processed"])
        for k_name in ("total_earned_gross", "total_employee_deductions", "net_duty_salary", "net_ot_salary", "total_net_payable", "employer_contributions", "employer_ctc"):
            kpis[k_name] = round(kpis[k_name], 2)

        monthly_series = []
        for m_idx in range(1, 13):
            ym = f"{year}-{m_idx:02d}"
            m_gross = 0.0
            m_net = 0.0
            m_ctc = 0.0
            has_rec = AttendanceRecord.objects.filter(attendance_date__startswith=ym)
            if company_id:
                has_rec = has_rec.filter(company_id=company_id)
            if has_rec.exists():
                for comp in companies:
                    ma = _compute_company_wagesheet_aggregates(comp, ym)
                    m_gross += ma["gross_salary"]
                    m_net += ma["net_payable"]
                    m_ctc += ma["employer_ctc"]
            monthly_series.append({
                "month": MONTH_NAMES[m_idx - 1],
                "gross_salary": round(m_gross, 2),
                "net_salary": round(m_net, 2),
                "employer_ctc": round(m_ctc, 2),
            })

        return Response({
            "kpis": kpis,
            "charts": {
                "monthly_series": monthly_series,
                "company_cost": company_table,
                "duty_vs_ot": {
                    "duty_salary": kpis["net_duty_salary"],
                    "ot_salary": kpis["net_ot_salary"],
                },
                "deduction_breakdown": [{"label": k, "amount": round(v, 2)} for k, v in ded_totals.items()],
                "pf_comparison": {"employee_pf": round(pf_ee, 2), "employer_pf": round(pf_er, 2)},
                "esic_comparison": {"employee_esic": round(esic_ee, 2), "employer_esic": round(esic_er, 2)},
                "employer_contribution_breakdown": [
                    {"label": "Employer PF", "amount": round(pf_er, 2)},
                    {"label": "Employer ESIC", "amount": round(esic_er, 2)},
                    {"label": "Employer LWF", "amount": round(er_lwf, 2)},
                    {"label": "Uniform", "amount": round(er_uni, 2)},
                ],
                "category_salary_distribution": [{"category": k, "amount": round(v, 2)} for k, v in cat_salary.items()],
                "processing_status": {
                    "processed": kpis["employees_processed"],
                    "pending": kpis["pending_generation"],
                    "draft_sheets": kpis["draft_sheets"],
                    "finalized_sheets": kpis["finalized_sheets"],
                },
                "actual_vs_earned": actual_vs_earned,
            },
            "table": company_table,
        })

    @action(detail=False, methods=["get"], url_path="master-data-overview")
    def master_data_overview(self, request):
        companies = list(Company.objects.all().order_by("name"))
        total_companies = len(companies)
        active_companies = sum(1 for c in companies if c.is_active)
        inactive_companies = total_companies - active_companies

        all_emps_qs = Employee_detail.objects.all()
        total_employees = all_emps_qs.count()
        active_emps = list(all_emps_qs.filter(is_deleted=False))
        active_employees = len(active_emps)
        inactive_employees = max(0, total_employees - active_employees)

        current_struct_emp_ids = set(
            EmployeeSalaryStructure.objects.filter(is_current=True).values_list("employee_id", flat=True)
        )

        missing_uan = 0
        missing_esic = 0
        missing_bank = 0
        missing_salary_structure = 0
        unassigned_category = 0
        incomplete_mandatory = 0
        incomplete_profiles = 0

        for e in active_emps:
            has_uan = bool((e.uan_no or "").strip())
            has_esic = bool((e.esic_no or "").strip())
            has_bank = bool((e.bank_name or "").strip() and (e.account_no or "").strip() and (e.ifsc_code or "").strip())
            has_salary = (e.id in current_struct_emp_ids) or (float(e.basic or 0) > 0)
            has_cat = bool(e.salary_category_id or (e.category or "").strip())
            has_mandatory = bool((e.balaji_emp_code or "").strip() and (e.name or "").strip() and e.company_id)

            if not has_uan:
                missing_uan += 1
            if not has_esic:
                missing_esic += 1
            if not has_bank:
                missing_bank += 1
            if not has_salary:
                missing_salary_structure += 1
            if not has_cat:
                unassigned_category += 1
            if not has_mandatory:
                incomplete_mandatory += 1

            if not (has_uan and has_esic and has_bank and has_salary and has_cat and has_mandatory):
                incomplete_profiles += 1

        # Preload category, component, and statutory rule counts per company
        cat_company_ids = set(
            CompanySalaryCategory.objects.filter(is_active=True).values_list("company_id", flat=True)
        )
        comp_company_ids = set(
            CompanySalaryComponent.objects.filter(is_enabled=True).values_list("company_id", flat=True)
        )
        stat_company_ids = set(
            CompanyStatutoryRule.objects.filter(is_enabled=True).values_list("company_id", flat=True)
        )

        readiness_list = []
        companies_with_pending = 0

        for c in companies:
            cat_status = "ready" if c.id in cat_company_ids else "pending"
            sal_formula_status = "ready" if c.id in comp_company_ids else "pending"
            stat_formula_status = "ready" if c.id in stat_company_ids else "pending"

            # Attendance Template readiness
            att_tpl = c.attendance_template
            if not att_tpl or not isinstance(att_tpl, list) or len(att_tpl) == 0:
                att_status = "pending"
            else:
                try:
                    validate_attendance_template_columns(att_tpl)
                    att_status = "ready"
                except Exception:
                    att_status = "invalid"

            # Wage Sheet Template readiness
            ws_tpl = c.wagesheet_template
            if not ws_tpl or not isinstance(ws_tpl, list) or len(ws_tpl) == 0:
                ws_status = "pending"
            else:
                try:
                    validate_wagesheet_template_columns(auto_map_wagesheet_columns(ws_tpl))
                    ws_status = "ready"
                except Exception:
                    ws_status = "invalid"

            # Compliance Template readiness
            comp_tpl = c.compliance_template
            if not comp_tpl or not isinstance(comp_tpl, dict) or not comp_tpl.get("sections"):
                comp_status = "pending"
            else:
                try:
                    validate_compliance_template(comp_tpl)
                    comp_status = "ready"
                except Exception:
                    comp_status = "invalid"

            # Salary Slip Template (optional custom template)
            slip_tpl = (c.formulas or {}).get("salary_slip_template") if isinstance(c.formulas, dict) else None
            slip_status = "ready" if (isinstance(slip_tpl, dict) and len(slip_tpl) > 0) else "not_applicable"

            statuses = [
                cat_status,
                sal_formula_status,
                stat_formula_status,
                att_status,
                ws_status,
                comp_status,
            ]
            has_pending_or_invalid = any(s in ("pending", "invalid") for s in statuses)
            if has_pending_or_invalid:
                companies_with_pending += 1

            readiness_list.append({
                "company_id": c.id,
                "company_name": c.name,
                "is_active": c.is_active,
                "location": c.address or c.vendor or "",
                "category_salary_master": cat_status,
                "employee_salary_formulas": sal_formula_status,
                "employee_statutory_formulas": stat_formula_status,
                "attendance_template": att_status,
                "wage_sheet_template": ws_status,
                "compliance_template": comp_status,
                "salary_slip_template": slip_status,
                "has_pending": has_pending_or_invalid,
            })

        return Response({
            "kpis": {
                "total_companies": total_companies,
                "active_companies": active_companies,
                "inactive_companies": inactive_companies,
                "total_employees": total_employees,
                "active_employees": active_employees,
                "inactive_employees": inactive_employees,
                "incomplete_employee_profiles": incomplete_profiles,
                "companies_with_pending_configs": companies_with_pending,
            },
            "action_required": {
                "missing_uan": missing_uan,
                "missing_esic": missing_esic,
                "missing_bank": missing_bank,
                "missing_salary_structure": missing_salary_structure,
                "unassigned_category": unassigned_category,
                "incomplete_mandatory": incomplete_mandatory,
            },
            "company_readiness": readiness_list,
        })
