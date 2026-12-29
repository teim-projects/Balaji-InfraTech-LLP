import datetime
import io
import math
from decimal import Decimal
from django.db.models import Q

import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from .models import (
    AttendanceBatch,
    AttendanceRecord,
    Company,
    CompanyStatutoryRule,
    EmployeeSalaryStructure,
    Employee_detail,
    PayrollBatch,
    PayrollRecord,
)


def default_payroll_config() -> dict:
    return {
        "enabled_methods": ["NEFT", "RTGS", "IMPS", "Cheque"],
        "bank_export_format": "neft_standard",
        "require_bank_details": True,
        "require_approval_before_export": True,
        "salary_slip_integration": True,
        "export_columns": [
            {"key": "employee_code", "label": "Employee Code", "visible": True},
            {"key": "employee_name", "label": "Employee Name", "visible": True},
            {"key": "gross_earnings", "label": "Gross Earnings", "visible": True},
            {"key": "total_deductions", "label": "Total Deductions", "visible": True},
            {"key": "net_payable", "label": "Net Payable", "visible": True},
            {"key": "approval_status", "label": "Approval Status", "visible": True},
            {"key": "payment_status", "label": "Payment Status", "visible": True},
            {"key": "paid_amount", "label": "Paid Amount", "visible": True},
            {"key": "payment_reference", "label": "Payment Reference", "visible": True},
        ],
    }


def merge_payroll_config(raw: dict | None) -> dict:
    base = default_payroll_config()
    if not isinstance(raw, dict) or not raw:
        return base
    return {
        "enabled_methods": raw.get("enabled_methods") if isinstance(raw.get("enabled_methods"), list) else base["enabled_methods"],
        "bank_export_format": raw.get("bank_export_format") or base["bank_export_format"],
        "require_bank_details": raw.get("require_bank_details") if raw.get("require_bank_details") is not None else base["require_bank_details"],
        "require_approval_before_export": raw.get("require_approval_before_export") if raw.get("require_approval_before_export") is not None else base["require_approval_before_export"],
        "salary_slip_integration": raw.get("salary_slip_integration") if raw.get("salary_slip_integration") is not None else base["salary_slip_integration"],
        "export_columns": raw.get("export_columns") if isinstance(raw.get("export_columns"), list) and len(raw["export_columns"]) > 0 else base["export_columns"],
    }


def _sf(val, default=0.0) -> float:
    try:
        if val is None or val == "":
            return default
        f = float(val)
        return f if math.isfinite(f) else default
    except (TypeError, ValueError):
        return default


def _full_name(emp: Employee_detail) -> str:
    if emp.name and str(emp.name).strip():
        return str(emp.name).strip()
    parts = [emp.first_name, emp.middle_name, emp.last_name]
    return " ".join(str(p).strip() for p in parts if p and str(p).strip())


def compute_company_payroll_for_month(company: Company, payroll_month: str) -> dict:
    """
    Authoritative Wage Sheet -> Payroll computation.
    Aggregates Duty & OT attendance rows per employee without duplicating employee-level liabilities,
    using company-specific salary structures, formula configs, and statutory rules.
    """
    att_batch = AttendanceBatch.objects.filter(company=company, payroll_month=payroll_month).first()
    att_q = Q(attendance_date__startswith=payroll_month)
    if att_batch:
        att_q = att_q | Q(batch=att_batch)

    att_records = list(
        AttendanceRecord.objects.filter(company=company)
        .filter(att_q)
        .select_related("employee")
    )
    if not att_records:
        return {
            "source_status": att_batch.status if att_batch else "not_generated",
            "wagesheet_version_ref": f"att_v{att_batch.template_version}" if att_batch else "none",
            "records": [],
        }

    employees = Employee_detail.objects.filter(company=company, is_deleted=False)
    emp_by_code = {str(e.balaji_emp_code).strip().upper(): e for e in employees if e.balaji_emp_code}

    structures = (
        EmployeeSalaryStructure.objects.filter(company=company, is_current=True)
        .order_by("-revision_number")
    )
    struct_by_emp_id = {}
    for st in structures:
        if st.employee_id not in struct_by_emp_id:
            struct_by_emp_id[st.employee_id] = st

    formulas = company.formulas or {}
    ws_formulas = formulas.get("wage_sheet") or {}
    comp_formulas = formulas.get("compliances") or {}
    statutory_rules = {
        r.code: r
        for r in CompanyStatutoryRule.objects.filter(company=company, is_enabled=True)
    }

    pf_ee_pct = _sf(ws_formulas.get("pf_employee_pct"), 12.0) / 100.0
    if "employee_pf" in statutory_rules and statutory_rules["employee_pf"].percentage is not None:
        pf_ee_pct = _sf(statutory_rules["employee_pf"].percentage, 12.0) / 100.0

    esic_ee_pct = _sf(comp_formulas.get("ee_esic_pct"), _sf(ws_formulas.get("esic_employee_pct"), 0.75)) / 100.0
    if "employee_esic" in statutory_rules and statutory_rules["employee_esic"].percentage is not None:
        esic_ee_pct = _sf(statutory_rules["employee_esic"].percentage, 0.75) / 100.0

    hra_pct = _sf(ws_formulas.get("hra_pct"), 5.0) / 100.0
    bonus_pct = _sf(ws_formulas.get("bonus_pct"), 8.33) / 100.0
    leave_pct = _sf(ws_formulas.get("leave_pct"), 5.0) / 100.0
    esic_calc_basis = ws_formulas.get("esic_calc_basis", "gross_minus_exempt")
    pt_low_thresh = _sf(ws_formulas.get("pt_slab_low_threshold"), 7500.0)
    pt_low_amt = _sf(ws_formulas.get("pt_slab_low_amount"), 175.0)
    pt_high_thresh = _sf(ws_formulas.get("pt_slab_high_threshold"), 10000.0)
    pt_high_amt = _sf(ws_formulas.get("pt_slab_high_amount"), 200.0)
    ee_lwf_fixed = _sf(ws_formulas.get("lwf_employee_fixed"), 25.0)
    ot_day_div = _sf(ws_formulas.get("ot_day_divisor"), 26.0)
    ot_hr_div = _sf(ws_formulas.get("ot_hour_divisor"), 8.0)

    # Group attendance rows by employee to prevent duplicate employees/salary amounts
    grouped = {}
    for idx, att in enumerate(att_records):
        emp = att.employee
        if not emp and att.emp_code:
            emp = emp_by_code.get(str(att.emp_code).strip().upper())
        key = f"emp_{emp.id}" if emp else f"code_{att.emp_code or idx}"
        if key not in grouped:
            grouped[key] = {"emp": emp, "rows": []}
        grouped[key]["rows"].append(att)

    computed_rows = []
    for bundle in grouped.values():
        emp = bundle["emp"]
        rows = bundle["rows"]
        first_att = rows[0]

        emp_code = (emp.balaji_emp_code if emp else None) or first_att.emp_code or ""
        emp_name = _full_name(emp) if emp else (first_att.emp_name or "")
        dept = (emp.department if emp else "") or ""
        desig = (emp.designation if emp else "") or ""
        cat = (emp.category if emp else "") or ""

        total_paid_days = 0.0
        total_ot_hours = 0.0
        canteen_ded = 0.0
        other_ded = 0.0
        for att in rows:
            dv = att.values or {}
            pd = _sf(dv.get("paid_days"), 0.0)
            if pd == 0.0:
                pd = _sf(att.payable_mandays, 0.0) or _sf(att.mandays, 0.0)
            total_paid_days += pd

            ot_h = _sf(dv.get("ot_hours"), 0.0)
            if ot_h == 0.0:
                ot_h = _sf(att.payable_ot, 0.0) or _sf(att.ot, 0.0)
            total_ot_hours += ot_h

            canteen_ded += _sf(dv.get("canteen"), _sf(att.canteen, 0.0))
            other_ded += _sf(dv.get("other_deduction"), _sf(att.deduction_other, 0.0))

        calc_days = float(emp.calculation_days) if (emp and emp.calculation_days) else 27.0
        st = struct_by_emp_id.get(emp.id) if emp else None
        comp_snap = (st.components_snapshot or {}) if st else {}

        basic_rate = _sf(comp_snap.get("basic"), _sf(emp.basic if emp else 0, 0.0))
        da_rate = _sf(comp_snap.get("da"), _sf(getattr(emp, "da", 0) if emp else 0, 0.0))
        cca_rate = _sf(comp_snap.get("cca_site_allowance"), _sf(emp.cca_site_allowance if emp else 0, 0.0))
        transport_rate = _sf(comp_snap.get("transport"), _sf(getattr(emp, "transport_allowance", 0) if emp else 0, 0.0))
        att_bonus_rate = _sf(comp_snap.get("attendance_bonus"), _sf(emp.attendance_bonus if emp else 0, 0.0))

        earned_basic = round((basic_rate / calc_days) * total_paid_days) if calc_days > 0 else 0.0
        earned_da = round((da_rate / calc_days) * total_paid_days) if calc_days > 0 else 0.0
        earned_cca = round((cca_rate / calc_days) * total_paid_days) if calc_days > 0 else 0.0
        earned_hra = round(earned_basic * hra_pct)
        earned_bonus = round((earned_basic + earned_da) * bonus_pct)
        earned_leave = round((earned_basic + earned_da) * leave_pct)
        earned_transport = round((transport_rate / calc_days) * total_paid_days) if calc_days > 0 else 0.0
        earned_att_bonus = round((att_bonus_rate / calc_days) * total_paid_days) if calc_days > 0 else 0.0
        hourly_rate = ((basic_rate + cca_rate) / ot_day_div / ot_hr_div) if (ot_day_div > 0 and ot_hr_div > 0) else 0.0
        ot_pay = round(total_ot_hours * hourly_rate)

        gross_earnings = float(
            earned_basic + earned_da + earned_cca + earned_hra + earned_bonus + earned_leave + earned_transport + earned_att_bonus + ot_pay
        )

        epf_wages = min(float(earned_basic + earned_da), 15000.0) if (earned_basic + earned_da) > 0 else 0.0
        ee_pf = round(min(epf_wages * pf_ee_pct, 15000.0 * pf_ee_pct)) if epf_wages > 0 else 0.0

        esic_base = float(max(0.0, gross_earnings - earned_transport - earned_bonus - earned_leave)) if esic_calc_basis != "earned_basic" else float(earned_basic)
        ee_esic = float(math.ceil(esic_base * esic_ee_pct)) if (esic_base > 0 and gross_earnings <= 21000.0) else 0.0

        pt_amt = 0.0
        if gross_earnings >= pt_high_thresh:
            pt_amt = pt_high_amt
        elif gross_earnings >= pt_low_thresh:
            pt_amt = pt_low_amt

        ee_lwf = ee_lwf_fixed if gross_earnings > 0 else 0.0
        total_deductions = float(ee_pf + ee_esic + pt_amt + ee_lwf + canteen_ded + other_ded)
        net_payable = max(0.0, round(gross_earnings - total_deductions))

        bank_name = (emp.bank_name if emp else "") or ""
        account_no = (emp.account_no if emp else "") or ""
        ifsc_code = (emp.ifsc_code if emp else "") or ""
        has_bank_issue = not (str(bank_name).strip() and str(account_no).strip() and str(ifsc_code).strip())

        computed_rows.append({
            "employee": emp,
            "employee_code": emp_code,
            "employee_name": emp_name,
            "department": dept,
            "designation": desig,
            "category": cat,
            "paid_days": total_paid_days,
            "ot_hours": total_ot_hours,
            "gross_earnings": gross_earnings,
            "total_deductions": total_deductions,
            "net_payable": net_payable,
            "components_breakdown": {
                "earnings": {
                    "Basic": earned_basic,
                    "DA": earned_da,
                    "HRA": earned_hra,
                    "Site Allowance / CCA": earned_cca,
                    "Transport": earned_transport,
                    "Attendance Bonus": earned_att_bonus,
                    "Bonus": earned_bonus,
                    "Leave Encashment": earned_leave,
                    "OT Pay": ot_pay,
                },
                "deductions": {
                    "Employee PF": ee_pf,
                    "Employee ESIC": ee_esic,
                    "Professional Tax": pt_amt,
                    "Employee LWF": ee_lwf,
                    "Canteen": canteen_ded,
                    "Other Deductions": other_ded,
                },
            },
            "bank_name": bank_name,
            "account_no": account_no,
            "ifsc_code": ifsc_code,
            "uan_no": (emp.uan_no if emp else "") or "",
            "esic_no": (emp.esic_no if emp else "") or "",
            "mobile_no": (emp.mobile_no if emp else "") or "",
            "has_bank_issue": has_bank_issue,
        })

    return {
        "source_status": att_batch.status if att_batch else "draft",
        "wagesheet_version_ref": f"att_v{att_batch.template_version}_{att_batch.updated_at.strftime('%Y%m%d%H%M')}" if att_batch else "synced",
        "records": computed_rows,
    }


def recompute_batch_summary(batch: PayrollBatch) -> PayrollBatch:
    recs = list(batch.records.all())
    total_emps = len(recs)
    approved_recs = [r for r in recs if r.approval_status == "approved"]
    approved_count = len(approved_recs)
    pending_count = total_emps - approved_count
    paid_count = sum(1 for r in recs if r.payment_status == "paid")

    total_gross = sum(float(r.gross_earnings or 0) for r in recs)
    total_ded = sum(float(r.total_deductions or 0) for r in recs)
    total_net = sum(float(r.net_payable or 0) for r in recs)
    approved_net = sum(float(r.net_payable or 0) for r in approved_recs)
    confirmed_paid = sum(float(r.paid_amount or 0) for r in approved_recs)
    outstanding = max(0.0, round(approved_net - confirmed_paid, 2))

    if total_emps == 0:
        b_status = "not_generated"
    elif approved_count == 0:
        b_status = "pending_approval"
    elif approved_count < total_emps:
        b_status = "partially_approved"
    elif paid_count == total_emps and total_emps > 0:
        b_status = "paid"
    elif confirmed_paid > 0:
        b_status = "partially_paid"
    else:
        b_status = "approved"

    batch.status = b_status
    batch.summary_totals = {
        "total_employees": total_emps,
        "approved_employees": approved_count,
        "pending_approval": pending_count,
        "payment_confirmed": paid_count,
        "total_gross": round(total_gross, 2),
        "total_deductions": round(total_ded, 2),
        "total_net": round(total_net, 2),
        "approved_net_payable": round(approved_net, 2),
        "confirmed_paid_amount": round(confirmed_paid, 2),
        "outstanding_payment": outstanding,
    }
    batch.save()
    return batch


def sync_company_payroll_for_month(company: Company, payroll_month: str, user=None) -> PayrollBatch:
    batch, _ = PayrollBatch.objects.get_or_create(
        company=company,
        payroll_month=payroll_month,
        defaults={
            "status": "pending_approval",
            "created_by": user if (user and user.is_authenticated) else None,
        },
    )
    computed = compute_company_payroll_for_month(company, payroll_month)
    existing_by_code = {r.employee_code: r for r in batch.records.all() if r.employee_code}

    for row in computed["records"]:
        code = row["employee_code"]
        ex = existing_by_code.get(code)
        if ex:
            # Never silently overwrite approved or paid records!
            if ex.approval_status == "approved" or ex.payment_status in ("paid", "partially_paid", "payment_initiated"):
                continue
            ex.employee = row["employee"]
            ex.employee_name = row["employee_name"]
            ex.department = row["department"]
            ex.designation = row["designation"]
            ex.category = row["category"]
            ex.paid_days = Decimal(str(row["paid_days"]))
            ex.ot_hours = Decimal(str(row["ot_hours"]))
            ex.gross_earnings = Decimal(str(row["gross_earnings"]))
            ex.total_deductions = Decimal(str(row["total_deductions"]))
            ex.net_payable = Decimal(str(row["net_payable"]))
            ex.components_breakdown = row["components_breakdown"]
            ex.bank_name = row["bank_name"]
            ex.account_no = row["account_no"]
            ex.ifsc_code = row["ifsc_code"]
            ex.uan_no = row["uan_no"]
            ex.esic_no = row["esic_no"]
            ex.mobile_no = row["mobile_no"]
            ex.has_bank_issue = row["has_bank_issue"]
            ex.save()
        else:
            PayrollRecord.objects.create(
                batch=batch,
                company=company,
                employee=row["employee"],
                employee_code=code,
                employee_name=row["employee_name"],
                department=row["department"],
                designation=row["designation"],
                category=row["category"],
                paid_days=Decimal(str(row["paid_days"])),
                ot_hours=Decimal(str(row["ot_hours"])),
                gross_earnings=Decimal(str(row["gross_earnings"])),
                total_deductions=Decimal(str(row["total_deductions"])),
                net_payable=Decimal(str(row["net_payable"])),
                components_breakdown=row["components_breakdown"],
                bank_name=row["bank_name"],
                account_no=row["account_no"],
                ifsc_code=row["ifsc_code"],
                uan_no=row["uan_no"],
                esic_no=row["esic_no"],
                mobile_no=row["mobile_no"],
                has_bank_issue=row["has_bank_issue"],
            )

    batch.needs_sync = False
    batch.wagesheet_version_ref = computed["wagesheet_version_ref"]
    if user and user.is_authenticated:
        batch.updated_by = user
    return recompute_batch_summary(batch)


def build_bank_export_xlsx(company: Company, records: list[PayrollRecord], payroll_month: str) -> io.BytesIO:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Bank Payment NEFT"

    headers = ["Sr No", "Emp Code", "Beneficiary Name", "Bank Name", "Account No", "IFSC Code", "Amount (INR)", "Payment Remark"]
    thin = Side(border_style="thin", color="CBD5E1")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(headers))
    tcell = ws.cell(row=1, column=1, value=f"{company.name} — Bank Transfer Sheet ({payroll_month})")
    tcell.font = Font(bold=True, size=12, color="0F172A")
    ws.row_dimensions[1].height = 24

    for idx, h in enumerate(headers, start=1):
        c = ws.cell(row=2, column=idx, value=h)
        c.fill = PatternFill(start_color="0F172A", end_color="0F172A", fill_type="solid")
        c.font = Font(bold=True, size=10, color="FFFFFF")
        c.alignment = Alignment(horizontal="center", vertical="center")
        c.border = border
        ws.column_dimensions[get_column_letter(idx)].width = 20 if idx in (3, 4, 5) else 15

    total_amt = 0.0
    for r_idx, rec in enumerate(records, start=3):
        outstanding_amt = max(0.0, float(rec.net_payable or 0) - float(rec.paid_amount or 0))
        total_amt += outstanding_amt
        vals = [
            r_idx - 2,
            rec.employee_code,
            rec.employee_name,
            rec.bank_name,
            rec.account_no,
            rec.ifsc_code,
            round(outstanding_amt, 2),
            f"Salary {payroll_month}",
        ]
        for c_idx, v in enumerate(vals, start=1):
            c = ws.cell(row=r_idx, column=c_idx, value=v)
            c.border = border
            if c_idx == 7:
                c.number_format = "#,##0.00"
                c.alignment = Alignment(horizontal="right")

    tot_row = len(records) + 3
    ws.cell(row=tot_row, column=1, value="TOTAL").font = Font(bold=True)
    tot_cell = ws.cell(row=tot_row, column=7, value=round(total_amt, 2))
    tot_cell.font = Font(bold=True)
    tot_cell.number_format = "#,##0.00"

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


def build_payroll_export_xlsx(company: Company, records: list[PayrollRecord], payroll_month: str) -> io.BytesIO:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Payroll Summary"

    headers = ["Sr No", "Emp Code", "Employee Name", "Gross Earnings", "Total Deductions", "Net Payable", "Approval", "Payment Status", "Paid Amount", "Reference"]
    thin = Side(border_style="thin", color="CBD5E1")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(headers))
    ws.cell(row=1, column=1, value=f"{company.name} — Payroll Register ({payroll_month})").font = Font(bold=True, size=12)

    for idx, h in enumerate(headers, start=1):
        c = ws.cell(row=2, column=idx, value=h)
        c.fill = PatternFill(start_color="1E40AF", end_color="1E40AF", fill_type="solid")
        c.font = Font(bold=True, size=10, color="FFFFFF")
        c.border = border
        ws.column_dimensions[get_column_letter(idx)].width = 18

    for r_idx, rec in enumerate(records, start=3):
        vals = [
            r_idx - 2,
            rec.employee_code,
            rec.employee_name,
            float(rec.gross_earnings or 0),
            float(rec.total_deductions or 0),
            float(rec.net_payable or 0),
            rec.approval_status,
            rec.payment_status,
            float(rec.paid_amount or 0),
            rec.payment_reference or "",
        ]
        for c_idx, v in enumerate(vals, start=1):
            c = ws.cell(row=r_idx, column=c_idx, value=v)
            c.border = border
            if c_idx in (4, 5, 6, 9):
                c.number_format = "#,##0.00"

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf
