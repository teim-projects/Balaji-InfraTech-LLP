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
    ComplianceBatch,
    ComplianceRecord,
    EmployeeSalaryStructure,
    Employee_detail,
)
from .statutory_engine import (
    FormulaValidationError,
    extract_expression_variables,
    safe_eval_expression,
)


def _col(
    col_id: str,
    field_code: str,
    label: str,
    group: str,
    color: str = "#1e40af",
    data_source: str = "compliance",
    field_mapping: str = "",
    data_type: str = "currency",
    width: int = 130,
    align: str = "right",
    formula_expression: str = "",
    required: bool = False,
    visible: bool = True,
):
    return {
        "id": col_id,
        "field_code": field_code,
        "label": label,
        "group": group,
        "color": color,
        "data_source": data_source,
        "field_mapping": field_mapping or field_code,
        "data_type": data_type,
        "width": width,
        "align": align,
        "formula_expression": formula_expression,
        "required": required,
        "visible": visible,
    }


def default_compliance_template() -> dict:
    return {
        "version": 1,
        "effective_from": datetime.date.today().isoformat(),
        "registration": {
            "epf_code": "",
            "esic_code": "",
            "pt_rc": "",
            "lwf_reg": "",
            "jurisdiction": "",
            "consolidated_group_code": "",
        },
        "applicable_types": {
            "epfo": True,
            "esic": True,
            "pt": True,
            "lwf": True,
        },
        "due_dates": {
            "epfo_day": 15,
            "esic_day": 15,
            "pt_day": 30,
            "lwf_day": 15,
        },
        "sections": {
            "epfo": [
                _col("c_epf_uan", "uan_number", "UAN", "EPFO / PF", "#1e40af", "employee_master", "uan_number", "text", 135, "left", required=True),
                _col("c_epf_name", "employee_name", "MEMBER NAME", "EPFO / PF", "#1e40af", "employee_master", "employee_name", "text", 185, "left", required=True),
                _col("c_epf_gross", "gross_wages", "GROSS WAGES", "EPFO / PF", "#1e40af", "wagesheet", "gross_wages", "currency", 120, "right"),
                _col("c_epf_wages", "epf_wages", "EPF WAGES", "EPFO / PF", "#1e40af", "wagesheet", "epf_wages", "currency", 115, "right"),
                _col("c_epf_eps_w", "eps_wages", "EPS WAGES", "EPFO / PF", "#1e40af", "wagesheet", "eps_wages", "currency", 115, "right"),
                _col("c_epf_edli", "edli_wages", "EDLI WAGES", "EPFO / PF", "#1e40af", "wagesheet", "edli_wages", "currency", 115, "right"),
                _col("c_epf_ee", "ee_pf", "EPF CONTRI REMITTED", "EPFO / PF", "#1e40af", "statutory", "ee_pf", "currency", 145, "right"),
                _col("c_epf_eps", "ee_eps", "EPS CONTRI REMITTED", "EPFO / PF", "#1e40af", "statutory", "ee_eps", "currency", 145, "right"),
                _col("c_epf_diff", "epf_eps_diff", "EPF EPS DIFF REMITTED", "EPFO / PF", "#1e40af", "statutory", "epf_eps_diff", "currency", 155, "right"),
                _col("c_epf_ncp", "ncp_days", "NCP DAYS", "EPFO / PF", "#1e40af", "attendance", "ncp_days", "decimal", 95, "center"),
                _col("c_epf_er_tot", "er_pf", "TOTAL ER PF", "EPFO / PF", "#1e40af", "statutory", "er_pf", "currency", 120, "right"),
            ],
            "esic": [
                _col("c_esic_code", "employee_code", "EMP CODE", "MEMBER", "#0f766e", "employee_master", "employee_code", "text", 110, "left"),
                _col("c_esic_name", "employee_name", "NAME", "MEMBER", "#0f766e", "employee_master", "employee_name", "text", 180, "left"),
                _col("c_esic_no", "esic_number", "ESIC NO", "MEMBER", "#0f766e", "employee_master", "esic_number", "text", 130, "left", required=True),
                _col("c_esic_wages", "esic_wages", "ESIC WAGES", "ESIC", "#0f766e", "wagesheet", "esic_wages", "currency", 120, "right"),
                _col("c_esic_ee", "ee_esic", "EMPLOYEE ESIC", "ESIC", "#0f766e", "statutory", "ee_esic", "currency", 125, "right"),
                _col("c_esic_er", "er_esic", "EMPLOYER ESIC", "ESIC", "#0f766e", "statutory", "er_esic", "currency", 125, "right"),
            ],
            "pt": [
                _col("c_pt_code", "employee_code", "EMP CODE", "PT", "#7c3aed", "employee_master", "employee_code", "text", 110, "left"),
                _col("c_pt_name", "employee_name", "NAME", "PT", "#7c3aed", "employee_master", "employee_name", "text", 180, "left"),
                _col("c_pt_gross", "gross_wages", "GROSS WAGES", "PT", "#7c3aed", "wagesheet", "gross_wages", "currency", 120, "right"),
                _col("c_pt_amt", "pt", "PROFESSIONAL TAX", "PT", "#7c3aed", "statutory", "pt", "currency", 135, "right"),
            ],
            "lwf": [
                _col("c_lwf_code", "employee_code", "EMP CODE", "LWF", "#b45309", "employee_master", "employee_code", "text", 110, "left"),
                _col("c_lwf_name", "employee_name", "NAME", "LWF", "#b45309", "employee_master", "employee_name", "text", 180, "left"),
                _col("c_lwf_ee", "ee_lwf", "EMPLOYEE LWF", "LWF", "#b45309", "statutory", "ee_lwf", "currency", 125, "right"),
                _col("c_lwf_er", "er_lwf", "EMPLOYER LWF", "LWF", "#b45309", "statutory", "er_lwf", "currency", 125, "right"),
            ],
        },
    }


def merge_with_default_compliance_template(raw: dict | None) -> dict:
    base = default_compliance_template()
    if not isinstance(raw, dict) or not raw:
        return base
    merged = {
        "version": raw.get("version") or base["version"],
        "effective_from": raw.get("effective_from") or base["effective_from"],
        "registration": {**base["registration"], **(raw.get("registration") or {})},
        "applicable_types": {**base["applicable_types"], **(raw.get("applicable_types") or {})},
        "due_dates": {**base["due_dates"], **(raw.get("due_dates") or {})},
        "sections": dict(base["sections"]),
    }
    raw_sections = raw.get("sections") or {}
    for sec_key in ("epfo", "esic", "pt", "lwf"):
        if isinstance(raw_sections.get(sec_key), list) and len(raw_sections[sec_key]) > 0:
            merged["sections"][sec_key] = raw_sections[sec_key]
    return merged


def validate_compliance_template(tpl: dict) -> dict:
    merged = merge_with_default_compliance_template(tpl)
    sample_ctx = {
        "gross_wages": 15000.0,
        "epf_wages": 15000.0,
        "eps_wages": 15000.0,
        "edli_wages": 15000.0,
        "esic_wages": 15000.0,
        "ee_pf": 1800.0,
        "er_pf": 1950.0,
        "ee_eps": 1250.0,
        "epf_eps_diff": 550.0,
        "ee_esic": 113.0,
        "er_esic": 488.0,
        "pt": 200.0,
        "ee_lwf": 25.0,
        "er_lwf": 75.0,
        "ncp_days": 2.0,
    }
    for sec_key, cols in merged["sections"].items():
        seen_codes = set()
        for idx, col in enumerate(cols):
            code = str(col.get("field_code") or f"{sec_key}_col_{idx + 1}").strip()
            if code in seen_codes:
                raise FormulaValidationError(f"Duplicate field code '{code}' in section '{sec_key}'.")
            seen_codes.add(code)
            col["field_code"] = code
            expr = str(col.get("formula_expression") or "").strip()
            if expr:
                # Validate safely with statutory_engine
                extract_expression_variables(expr)
                safe_eval_expression(expr, sample_ctx)
                sample_ctx[code] = 100.0
    return merged


def _safe_float(val, default=0.0) -> float:
    try:
        if val is None or val == "":
            return default
        f = float(val)
        return f if math.isfinite(f) else default
    except (TypeError, ValueError):
        return default


def _build_emp_full_name(emp: Employee_detail) -> str:
    if emp.name and str(emp.name).strip():
        return str(emp.name).strip()
    parts = [emp.first_name, emp.middle_name, emp.last_name]
    return " ".join(str(p).strip() for p in parts if p and str(p).strip())


def compute_company_compliance_for_month(company: Company, payroll_month: str) -> dict:
    """
    Authoritative Wage Sheet -> Compliance synchronization engine.
    Aggregates period attendance & wage sheet records per employee without
    duplicating employee-level statutory caps when Duty & OT are recorded separately.
    """
    template = merge_with_default_compliance_template(company.compliance_template)
    applicable_types = template["applicable_types"]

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
            "validation_errors": [],
            "totals": {},
        }

    employees = Employee_detail.objects.filter(company=company, is_deleted=False)
    emp_by_id = {e.id: e for e in employees}
    emp_by_code = {str(e.balaji_emp_code).strip().upper(): e for e in employees if e.balaji_emp_code}

    # Latest EmployeeSalaryStructure per employee
    structures = (
        EmployeeSalaryStructure.objects.filter(company=company, is_current=True)
        .select_related("employee")
        .order_by("-revision_number")
    )
    struct_by_emp_id = {}
    for st in structures:
        if st.employee_id not in struct_by_emp_id:
            struct_by_emp_id[st.employee_id] = st

    # Authoritative company formula / statutory rates
    formulas = company.formulas or {}
    ws_formulas = formulas.get("wage_sheet") or {}
    comp_formulas = formulas.get("compliances") or {}

    statutory_rules = {
        r.code: r
        for r in CompanyStatutoryRule.objects.filter(company=company, is_enabled=True)
    }

    pf_ee_pct = _safe_float(ws_formulas.get("pf_employee_pct"), 12.0) / 100.0
    if "employee_pf" in statutory_rules and statutory_rules["employee_pf"].percentage is not None:
        pf_ee_pct = _safe_float(statutory_rules["employee_pf"].percentage, 12.0) / 100.0

    pf_er_pct = _safe_float(
        comp_formulas.get("er_pf_pct"),
        _safe_float(company.pf, 13.0),
    ) / 100.0
    if "employer_pf" in statutory_rules and statutory_rules["employer_pf"].percentage is not None:
        pf_er_pct = _safe_float(statutory_rules["employer_pf"].percentage, 13.0) / 100.0

    esic_ee_pct = _safe_float(
        comp_formulas.get("ee_esic_pct"),
        _safe_float(ws_formulas.get("esic_employee_pct"), 0.75),
    ) / 100.0
    if "employee_esic" in statutory_rules and statutory_rules["employee_esic"].percentage is not None:
        esic_ee_pct = _safe_float(statutory_rules["employee_esic"].percentage, 0.75) / 100.0

    esic_er_pct = _safe_float(
        comp_formulas.get("er_esic_pct"),
        _safe_float(company.esic, 3.25),
    ) / 100.0
    if "employer_esic" in statutory_rules and statutory_rules["employer_esic"].percentage is not None:
        esic_er_pct = _safe_float(statutory_rules["employer_esic"].percentage, 3.25) / 100.0

    hra_pct = _safe_float(ws_formulas.get("hra_pct"), 5.0) / 100.0
    bonus_pct = _safe_float(ws_formulas.get("bonus_pct"), 8.33) / 100.0
    leave_pct = _safe_float(ws_formulas.get("leave_pct"), 5.0) / 100.0
    esic_calc_basis = ws_formulas.get("esic_calc_basis", "gross_minus_exempt")
    pt_low_thresh = _safe_float(ws_formulas.get("pt_slab_low_threshold"), 7500.0)
    pt_low_amt = _safe_float(ws_formulas.get("pt_slab_low_amount"), 175.0)
    pt_high_thresh = _safe_float(ws_formulas.get("pt_slab_high_threshold"), 10000.0)
    pt_high_amt = _safe_float(ws_formulas.get("pt_slab_high_amount"), 200.0)
    ee_lwf_fixed = _safe_float(ws_formulas.get("lwf_employee_fixed"), 25.0)
    er_lwf_fixed = _safe_float(company.lwf, 75.0)

    # Group attendance records by employee_id or employee_code so separate Duty & OT rows aggregate cleanly
    grouped_att = {}
    for idx, att in enumerate(att_records):
        emp = att.employee
        if not emp and att.emp_code:
            emp = emp_by_code.get(str(att.emp_code).strip().upper())
        key = f"emp_{emp.id}" if emp else f"code_{att.emp_code or idx}"
        if key not in grouped_att:
            grouped_att[key] = {"emp": emp, "rows": []}
        grouped_att[key]["rows"].append(att)

    computed_rows = []
    batch_validation_errors = []

    for key, bundle in grouped_att.items():
        emp = bundle["emp"]
        rows = bundle["rows"]
        first_att = rows[0]

        emp_code = (emp.balaji_emp_code if emp else None) or first_att.emp_code or ""
        emp_name = _build_emp_full_name(emp) if emp else (first_att.emp_name or "")
        uan_no = (emp.uan_no if emp else "") or ""
        esic_no = (emp.esic_no if emp else "") or ""

        # Aggregate days & hours across multiple worksheets/records for the same employee
        total_paid_days = 0.0
        total_ot_hours = 0.0
        actual_days = 0.0
        for att in rows:
            dv = att.values or {}
            pd = _safe_float(dv.get("paid_days"), 0.0)
            if pd == 0.0:
                pd = _safe_float(att.payable_mandays, 0.0) or _safe_float(att.mandays, 0.0)
            total_paid_days += pd
            ot_h = _safe_float(dv.get("ot_hours"), 0.0)
            if ot_h == 0.0:
                ot_h = _safe_float(att.payable_ot, 0.0) or _safe_float(att.ot, 0.0)
            total_ot_hours += ot_h
            ad = _safe_float(dv.get("actual_days"), 0.0)
            if ad > actual_days:
                actual_days = ad

        calc_days = float(emp.calculation_days) if (emp and emp.calculation_days) else 27.0
        if actual_days <= 0:
            actual_days = calc_days

        # Salary structure rates
        st = struct_by_emp_id.get(emp.id) if emp else None
        comp_snap = (st.components_snapshot or {}) if st else {}
        basic_rate = _safe_float(comp_snap.get("basic"), _safe_float(emp.basic if emp else 0, 0.0))
        da_rate = _safe_float(comp_snap.get("da"), _safe_float(getattr(emp, "da", 0) if emp else 0, 0.0))
        cca_rate = _safe_float(comp_snap.get("cca_site_allowance"), _safe_float(emp.cca_site_allowance if emp else 0, 0.0))
        transport_rate = _safe_float(comp_snap.get("transport"), _safe_float(getattr(emp, "transport_allowance", 0) if emp else 0, 0.0))
        att_bonus_rate = _safe_float(comp_snap.get("attendance_bonus"), _safe_float(emp.attendance_bonus if emp else 0, 0.0))

        # Earned wages (prorated by paid_days / calc_days)
        earned_basic = round((basic_rate / calc_days) * total_paid_days) if calc_days > 0 else 0.0
        earned_da = round((da_rate / calc_days) * total_paid_days) if calc_days > 0 else 0.0
        earned_cca = round((cca_rate / calc_days) * total_paid_days) if calc_days > 0 else 0.0
        earned_hra = round(earned_basic * hra_pct)
        earned_bonus = round((earned_basic + earned_da) * bonus_pct)
        earned_leave = round((earned_basic + earned_da) * leave_pct)
        earned_transport = round((transport_rate / calc_days) * total_paid_days) if calc_days > 0 else 0.0
        earned_att_bonus = round((att_bonus_rate / calc_days) * total_paid_days) if calc_days > 0 else 0.0

        # OT Pay
        ot_day_div = _safe_float(ws_formulas.get("ot_day_divisor"), 26.0)
        ot_hr_div = _safe_float(ws_formulas.get("ot_hour_divisor"), 8.0)
        hourly_rate = ((basic_rate + cca_rate) / ot_day_div / ot_hr_div) if (ot_day_div > 0 and ot_hr_div > 0) else 0.0
        ot_pay = round(total_ot_hours * hourly_rate)

        gross_wages = float(
            earned_basic + earned_da + earned_cca + earned_hra + earned_bonus + earned_leave + earned_transport + earned_att_bonus + ot_pay
        )
        epf_wages = min(float(earned_basic + earned_da), 15000.0) if (earned_basic + earned_da) > 0 else 0.0
        eps_wages = epf_wages
        edli_wages = epf_wages
        esic_wages = float(max(0.0, gross_wages - earned_transport - earned_bonus - earned_leave)) if esic_calc_basis != "earned_basic" else float(earned_basic)

        pf_applicable = bool(applicable_types.get("epfo", True))
        esic_applicable = bool(applicable_types.get("esic", True)) and (gross_wages <= 21000.0 or esic_wages <= 21000.0)
        pt_applicable = bool(applicable_types.get("pt", True))
        lwf_applicable = bool(applicable_types.get("lwf", True))

        ee_pf = round(min(epf_wages * pf_ee_pct, 15000.0 * pf_ee_pct)) if (pf_applicable and epf_wages > 0) else 0.0
        ee_eps = round(eps_wages * 0.0833) if (pf_applicable and eps_wages > 0) else 0.0
        epf_eps_diff = max(0.0, round(ee_pf - ee_eps)) if pf_applicable else 0.0
        er_pf = round(epf_wages * pf_er_pct) if (pf_applicable and epf_wages > 0) else 0.0

        ee_esic = float(math.ceil(esic_wages * esic_ee_pct)) if (esic_applicable and esic_wages > 0) else 0.0
        er_esic = float(math.ceil(esic_wages * esic_er_pct)) if (esic_applicable and esic_wages > 0) else 0.0

        pt_amt = 0.0
        if pt_applicable and gross_wages > 0:
            if gross_wages >= pt_high_thresh:
                pt_amt = pt_high_amt
            elif gross_wages >= pt_low_thresh:
                pt_amt = pt_low_amt

        ee_lwf = ee_lwf_fixed if (lwf_applicable and gross_wages > 0) else 0.0
        er_lwf = er_lwf_fixed if (lwf_applicable and gross_wages > 0) else 0.0
        ncp_days = max(0.0, round(calc_days - total_paid_days, 2))

        issues = []
        if not emp:
            issues.append(f"Employee '{emp_code}' not found in Employee Master.")
        if total_paid_days > 0 and basic_rate <= 0:
            issues.append("Missing Basic Salary rate in Employee Salary Structure / Master.")
        if pf_applicable and not str(uan_no).strip():
            issues.append("Missing required UAN for EPFO return.")
        if esic_applicable and not str(esic_no).strip():
            issues.append("Missing required ESIC Number for ESIC return.")

        if issues:
            batch_validation_errors.append(f"{emp_code or emp_name}: {'; '.join(issues)}")

        ctx = {
            "employee_code": emp_code,
            "employee_name": emp_name,
            "uan_number": uan_no,
            "esic_number": esic_no,
            "gross_wages": gross_wages,
            "epf_wages": epf_wages,
            "eps_wages": eps_wages,
            "edli_wages": edli_wages,
            "esic_wages": esic_wages,
            "ee_pf": ee_pf,
            "er_pf": er_pf,
            "ee_eps": ee_eps,
            "epf_eps_diff": epf_eps_diff,
            "ee_esic": ee_esic,
            "er_esic": er_esic,
            "pt": pt_amt,
            "ee_lwf": ee_lwf,
            "er_lwf": er_lwf,
            "ncp_days": ncp_days,
            "paid_days": total_paid_days,
            "ot_hours": total_ot_hours,
        }

        # Evaluate any custom formula fields from compliance template
        for sec_cols in template.get("sections", {}).values():
            for col in sec_cols:
                expr = str(col.get("formula_expression") or "").strip()
                fc = col.get("field_code")
                if expr and fc:
                    try:
                        ctx[fc] = round(safe_eval_expression(expr, ctx), 2)
                    except FormulaValidationError as exc:
                        issues.append(f"Formula '{fc}': {exc}")

        computed_rows.append({
            "employee": emp,
            "employee_code": emp_code,
            "employee_name": emp_name,
            "uan_number": uan_no,
            "esic_number": esic_no,
            "gross_wages": gross_wages,
            "epf_wages": epf_wages,
            "eps_wages": eps_wages,
            "edli_wages": edli_wages,
            "esic_wages": esic_wages,
            "ee_pf": ee_pf,
            "er_pf": er_pf,
            "ee_eps": ee_eps,
            "epf_eps_diff": epf_eps_diff,
            "ee_esic": ee_esic,
            "er_esic": er_esic,
            "pt": pt_amt,
            "ee_lwf": ee_lwf,
            "er_lwf": er_lwf,
            "ncp_days": ncp_days,
            "pf_applicable": pf_applicable,
            "esic_applicable": esic_applicable,
            "pt_applicable": pt_applicable,
            "lwf_applicable": lwf_applicable,
            "source_data": ctx,
            "validation_issues": issues,
            "is_valid": len(issues) == 0,
        })

    if att_batch and att_batch.status not in ("approved", "locked"):
        batch_validation_errors.insert(
            0,
            f"Source Attendance/Wage Sheet batch is '{att_batch.status}' (must be Approved before filing).",
        )

    totals = {
        "employees_covered": len(computed_rows),
        "missing_uan_count": sum(1 for r in computed_rows if r["pf_applicable"] and not str(r["uan_number"]).strip()),
        "missing_esic_count": sum(1 for r in computed_rows if r["esic_applicable"] and not str(r["esic_number"]).strip()),
        "ee_pf": round(sum(r["ee_pf"] for r in computed_rows), 2),
        "er_pf": round(sum(r["er_pf"] for r in computed_rows), 2),
        "ee_esic": round(sum(r["ee_esic"] for r in computed_rows), 2),
        "er_esic": round(sum(r["er_esic"] for r in computed_rows), 2),
        "pt": round(sum(r["pt"] for r in computed_rows), 2),
        "ee_lwf": round(sum(r["ee_lwf"] for r in computed_rows), 2),
        "er_lwf": round(sum(r["er_lwf"] for r in computed_rows), 2),
    }
    totals["total_pf"] = round(totals["ee_pf"] + totals["er_pf"], 2)
    totals["total_esic"] = round(totals["ee_esic"] + totals["er_esic"], 2)
    totals["total_lwf"] = round(totals["ee_lwf"] + totals["er_lwf"], 2)
    totals["total_ee_statutory"] = round(totals["ee_pf"] + totals["ee_esic"] + totals["pt"] + totals["ee_lwf"], 2)
    totals["total_er_statutory"] = round(totals["er_pf"] + totals["er_esic"] + totals["er_lwf"], 2)
    totals["total_statutory_liability"] = round(
        totals["total_pf"] + totals["total_esic"] + totals["pt"] + totals["total_lwf"], 2
    )

    return {
        "source_status": att_batch.status if att_batch else "draft",
        "wagesheet_version_ref": f"att_v{att_batch.template_version}_{att_batch.updated_at.strftime('%Y%m%d%H%M')}" if att_batch else "synced",
        "records": computed_rows,
        "validation_errors": batch_validation_errors,
        "totals": totals,
    }


def sync_company_compliance_for_month(company: Company, payroll_month: str, user=None) -> ComplianceBatch:
    batch, created = ComplianceBatch.objects.get_or_create(
        company=company,
        payroll_month=payroll_month,
        compliance_type="all",
        defaults={
            "status": "draft",
            "created_by": user if (user and user.is_authenticated) else None,
        },
    )
    if not created and batch.status in ("filed", "paid"):
        raise ValueError("Cannot overwrite a filed or paid compliance return. Use Authorized Revision first.")

    result = compute_company_compliance_for_month(company, payroll_month)
    ComplianceRecord.objects.filter(batch=batch).delete()

    bulk_records = []
    for r in result["records"]:
        bulk_records.append(
            ComplianceRecord(
                batch=batch,
                company=company,
                employee=r["employee"],
                employee_code=r["employee_code"],
                employee_name=r["employee_name"],
                uan_number=r["uan_number"],
                esic_number=r["esic_number"],
                gross_wages=Decimal(str(r["gross_wages"])),
                epf_wages=Decimal(str(r["epf_wages"])),
                eps_wages=Decimal(str(r["eps_wages"])),
                edli_wages=Decimal(str(r["edli_wages"])),
                esic_wages=Decimal(str(r["esic_wages"])),
                ee_pf=Decimal(str(r["ee_pf"])),
                er_pf=Decimal(str(r["er_pf"])),
                ee_eps=Decimal(str(r["ee_eps"])),
                epf_eps_diff=Decimal(str(r["epf_eps_diff"])),
                ee_esic=Decimal(str(r["ee_esic"])),
                er_esic=Decimal(str(r["er_esic"])),
                pt=Decimal(str(r["pt"])),
                ee_lwf=Decimal(str(r["ee_lwf"])),
                er_lwf=Decimal(str(r["er_lwf"])),
                ncp_days=Decimal(str(r["ncp_days"])),
                pf_applicable=r["pf_applicable"],
                esic_applicable=r["esic_applicable"],
                pt_applicable=r["pt_applicable"],
                lwf_applicable=r["lwf_applicable"],
                source_data=r["source_data"],
                validation_issues=r["validation_issues"],
                is_valid=r["is_valid"],
            )
        )
    if bulk_records:
        ComplianceRecord.objects.bulk_create(bulk_records)

    has_errors = len(result["validation_errors"]) > 0
    new_status = "not_generated" if len(bulk_records) == 0 else ("validation_required" if has_errors else "draft")
    history = list(batch.audit_history or [])
    history.append({
        "action": "sync",
        "status": new_status,
        "user": getattr(user, "username", "system") if user else "system",
        "timestamp": datetime.datetime.utcnow().isoformat() + "Z",
        "note": f"Synced {len(bulk_records)} records from Wage Sheet.",
    })

    batch.status = new_status
    batch.needs_sync = False
    batch.wagesheet_version_ref = result["wagesheet_version_ref"]
    batch.template_version = int((company.compliance_template or {}).get("version") or 1)
    batch.summary_totals = result["totals"]
    batch.validation_errors = result["validation_errors"]
    batch.audit_history = history
    if user and user.is_authenticated:
        batch.updated_by = user
    batch.save()
    return batch


def build_epfo_ecr_txt(records: list[ComplianceRecord]) -> str:
    lines = []
    for r in records:
        if not r.pf_applicable:
            continue
        row = [
            str(r.uan_number or "").strip(),
            str(r.employee_name or "").strip().upper(),
            str(int(round(float(r.gross_wages or 0)))),
            str(int(round(float(r.epf_wages or 0)))),
            str(int(round(float(r.eps_wages or 0)))),
            str(int(round(float(r.edli_wages or 0)))),
            str(int(round(float(r.ee_pf or 0)))),
            str(int(round(float(r.ee_eps or 0)))),
            str(int(round(float(r.epf_eps_diff or 0)))),
            str(int(round(float(r.ncp_days or 0)))),
            "0",
        ]
        lines.append("#~#".join(row))
    return "\n".join(lines)


def build_compliance_xlsx(company: Company, records: list[ComplianceRecord], section_type: str, payroll_month: str) -> io.BytesIO:
    template = merge_with_default_compliance_template(company.compliance_template)
    if section_type == "all":
        cols = []
        for k in ("epfo", "esic", "pt", "lwf"):
            if template["applicable_types"].get(k, True):
                cols.extend([c for c in template["sections"].get(k, []) if c.get("visible", True)])
    else:
        cols = [c for c in template["sections"].get(section_type, []) if c.get("visible", True)]

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = f"{section_type.upper()} Compliance"[:31]

    thin_side = Side(border_style="thin", color="CBD5E1")
    cell_border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)

    # Title row
    total_cols = max(1, len(cols))
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=total_cols)
    title_cell = ws.cell(row=1, column=1, value=f"{company.name} — {section_type.upper()} Compliance Report ({payroll_month})")
    title_cell.font = Font(bold=True, size=12, color="0F172A")
    title_cell.alignment = Alignment(horizontal="left", vertical="center")
    ws.row_dimensions[1].height = 24

    # Header row
    for idx, col in enumerate(cols, start=1):
        hex_color = str(col.get("color") or "#1e40af").replace("#", "")
        if len(hex_color) != 6:
            hex_color = "1e40af"
        cell = ws.cell(row=2, column=idx, value=col.get("label") or col.get("field_code"))
        cell.fill = PatternFill(start_color=hex_color, end_color=hex_color, fill_type="solid")
        cell.font = Font(bold=True, size=10, color="FFFFFF")
        cell.alignment = Alignment(horizontal=col.get("align", "center"), vertical="center")
        cell.border = cell_border
        ws.column_dimensions[get_column_letter(idx)].width = max(12, int((col.get("width") or 120) / 8))
    ws.row_dimensions[2].height = 22

    # Data rows
    for r_idx, rec in enumerate(records, start=3):
        src = rec.source_data or {}
        for c_idx, col in enumerate(cols, start=1):
            fc = col.get("field_code")
            val = src.get(fc, getattr(rec, fc, ""))
            if col.get("data_type") in ("currency", "decimal"):
                val = _safe_float(val, 0.0)
            cell = ws.cell(row=r_idx, column=c_idx, value=val)
            cell.alignment = Alignment(horizontal=col.get("align", "left"), vertical="center")
            cell.border = cell_border
            if col.get("data_type") == "currency":
                cell.number_format = "#,##0.00"

    # Totals row
    if records:
        tot_row = len(records) + 3
        for c_idx, col in enumerate(cols, start=1):
            fc = col.get("field_code")
            cell = ws.cell(row=tot_row, column=c_idx)
            cell.font = Font(bold=True, size=10)
            cell.fill = PatternFill(start_color="F1F5F9", end_color="F1F5F9", fill_type="solid")
            cell.border = cell_border
            if c_idx == 1:
                cell.value = f"TOTAL ({len(records)})"
            elif col.get("data_type") in ("currency", "decimal"):
                col_sum = sum(_safe_float((r.source_data or {}).get(fc, getattr(r, fc, 0)), 0.0) for r in records)
                cell.value = round(col_sum, 2)
                cell.alignment = Alignment(horizontal="right", vertical="center")
                if col.get("data_type") == "currency":
                    cell.number_format = "#,##0.00"

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf
