from decimal import Decimal, ROUND_HALF_UP, ROUND_CEILING, ROUND_FLOOR
from .statutory_engine import (
    FormulaValidationError,
    extract_expression_variables,
    safe_eval_expression,
)


WAGESHEET_COLUMN_TYPES = [
    ("auto_number", "Auto Number"),
    ("employee_master", "Employee Master Field"),
    ("salary_structure", "Employee Salary Structure Field"),
    ("attendance", "Attendance Field"),
    ("deduction", "Deduction Field"),
    ("company_config", "Company Configuration Field"),
    ("statutory_config", "Statutory Configuration Field"),
    ("manual_input", "Manual Input"),
    ("calculated", "Calculated Field"),
]

STATIC_FIELD_CATALOG = {
    "auto_number": [
        {"code": "serial_no", "label": "S.No"},
    ],
    "employee_master": [
        {"code": "employee_code", "label": "Employee Code (EMP ID)"},
        {"code": "hrms_id", "label": "HRMS ID / Gate No."},
        {"code": "employee_name", "label": "Employee Name"},
        {"code": "father_name", "label": "Father / Husband Name"},
        {"code": "gender", "label": "Gender"},
        {"code": "address", "label": "Address"},
        {"code": "dob", "label": "Date of Birth"},
        {"code": "joining_date", "label": "Date of Joining (DOJ)"},
        {"code": "adhar_no", "label": "Aadhaar Number"},
        {"code": "bank_name", "label": "Bank Name"},
        {"code": "account_no", "label": "Bank Account No."},
        {"code": "ifsc_code", "label": "IFSC Code"},
        {"code": "uan_number", "label": "UAN Number"},
        {"code": "esic_number", "label": "ESIC Number"},
        {"code": "mobile_no", "label": "Mobile Number"},
        {"code": "nominee_name", "label": "Nominee Name"},
        {"code": "department", "label": "Department"},
        {"code": "designation", "label": "Designation"},
        {"code": "qualification", "label": "Qualification"},
        {"code": "category", "label": "Category"},
    ],
    "salary_structure": [
        {"code": "calculation_days", "label": "Default Calculation Days"},
        {"code": "basic", "label": "Basic Salary"},
        {"code": "da", "label": "DA"},
        {"code": "cca_site_allowance", "label": "CCA / Site Allowance"},
        {"code": "hra", "label": "HRA"},
        {"code": "attendance_bonus", "label": "Attendance Bonus"},
        {"code": "bonus", "label": "Bonus"},
        {"code": "leave_encashment", "label": "Leave Encashment"},
        {"code": "transport", "label": "Transport Allowance"},
        {"code": "transport_allowance", "label": "Transport Allowance (Alias)"},
        {"code": "uniform_shoes", "label": "Uniform & Shoes"},
        {"code": "gross_salary", "label": "Actual Gross Salary"},
        {"code": "ctc", "label": "Monthly CTC"},
        {"code": "per_day_ctc", "label": "Per Day CTC"},
    ],
    "attendance": [
        {"code": "actual_days", "label": "Actual Days"},
        {"code": "paid_days", "label": "Paid Days"},
        {"code": "regular_paid_hours", "label": "Paid Hours"},
        {"code": "ot_hours", "label": "OT Hours"},
        {"code": "work_days", "label": "Work Days"},
        {"code": "c_off", "label": "Compensatory Off (C-Off)"},
        {"code": "ph", "label": "Paid Holidays (PH)"},
        {"code": "payable_mandays", "label": "Payable Mandays"},
        {"code": "payable_ot", "label": "Payable OT"},
        {"code": "remark", "label": "Attendance Remarks"},
    ],
    "deduction": [
        {"code": "other_deduction", "label": "Other Deductions"},
        {"code": "shoes_deduction", "label": "Shoes & T-Shirt Deduction"},
        {"code": "rashan", "label": "Rashan Deduction"},
        {"code": "room_rent", "label": "Room Rent"},
        {"code": "light_bill", "label": "Light Bill"},
        {"code": "lpg", "label": "LPG"},
        {"code": "advance", "label": "Advance"},
        {"code": "canteen", "label": "Canteen Charges"},
        {"code": "total_additional_deductions", "label": "Total Additional Deductions"},
    ],
    "company_config": [
        {"code": "pf_employer_pct", "label": "Company PF %"},
        {"code": "esic_employer_pct", "label": "Company ESIC %"},
        {"code": "lwf_employer_amt", "label": "Company LWF Amount"},
        {"code": "uniform_charge", "label": "Company Uniform Charge"},
        {"code": "admin_charge_pct", "label": "Company Service / Admin %"},
        {"code": "ot_day_divisor", "label": "OT Day Divisor (e.g. 26)"},
        {"code": "standard_hours", "label": "Standard Working Hours (e.g. 8)"},
        {"code": "canteen_rate", "label": "Canteen Daily Rate"},
    ],
    "statutory_config": [
        {"code": "employee_pf_pct", "label": "Employee PF %"},
        {"code": "employer_pf_pct", "label": "Employer PF %"},
        {"code": "employee_esic_pct", "label": "Employee ESIC %"},
        {"code": "employer_esic_pct", "label": "Employer ESIC %"},
        {"code": "pf_wage_ceiling", "label": "PF Wage Ceiling"},
        {"code": "esic_wage_ceiling", "label": "ESIC Wage Ceiling"},
        {"code": "employee_lwf_amt", "label": "Employee LWF Amount"},
        {"code": "employer_lwf_amt", "label": "Employer LWF Amount"},
        {"code": "professional_tax_amt", "label": "Professional Tax Amount"},
    ],
}

# Unambiguous heading -> (column_type, data_source, field_mapping, field_code)
UNAMBIGUOUS_HEADING_MAP = {
    "sno": ("auto_number", "System", "serial_no", "serial_no"),
    "srno": ("auto_number", "System", "serial_no", "serial_no"),
    "empcode": ("employee_master", "Employee Master", "employee_code", "employee_code"),
    "empid": ("employee_master", "Employee Master", "employee_code", "employee_code"),
    "balajiempcode": ("employee_master", "Employee Master", "employee_code", "employee_code"),
    "newhrmsid": ("employee_master", "Employee Master", "hrms_id", "hrms_id"),
    "hrmsid": ("employee_master", "Employee Master", "hrms_id", "hrms_id"),
    "gateno": ("employee_master", "Employee Master", "hrms_id", "hrms_id"),
    "name": ("employee_master", "Employee Master", "employee_name", "employee_name"),
    "fathername": ("employee_master", "Employee Master", "father_name", "father_name"),
    "sex": ("employee_master", "Employee Master", "gender", "gender"),
    "gender": ("employee_master", "Employee Master", "gender", "gender"),
    "address": ("employee_master", "Employee Master", "address", "address"),
    "dob": ("employee_master", "Employee Master", "dob", "dob"),
    "doj": ("employee_master", "Employee Master", "joining_date", "joining_date"),
    "adharno": ("employee_master", "Employee Master", "adhar_no", "adhar_no"),
    "bankname": ("employee_master", "Employee Master", "bank_name", "bank_name"),
    "acno": ("employee_master", "Employee Master", "account_no", "account_no"),
    "ifsccode": ("employee_master", "Employee Master", "ifsc_code", "ifsc_code"),
    "uanno": ("employee_master", "Employee Master", "uan_number", "uan_number"),
    "esicno": ("employee_master", "Employee Master", "esic_number", "esic_number"),
    "mobileno": ("employee_master", "Employee Master", "mobile_no", "mobile_no"),
    "nominee": ("employee_master", "Employee Master", "nominee_name", "nominee_name"),
    "department": ("employee_master", "Employee Master", "department", "department"),
    "designation": ("employee_master", "Employee Master", "designation", "designation"),
    "qualification": ("employee_master", "Employee Master", "qualification", "qualification"),
    "category": ("employee_master", "Employee Master", "category", "category"),
    "calcdays": ("salary_structure", "Salary Structure", "calculation_days", "calculation_days"),
    "actualdays": ("attendance", "Attendance", "actual_days", "actual_days"),
    "workdays": ("attendance", "Attendance", "work_days", "work_days"),
    "coff": ("attendance", "Attendance", "c_off", "c_off"),
    "ph": ("attendance", "Attendance", "ph", "ph"),
    "paiddays": ("attendance", "Attendance", "paid_days", "paid_days"),
    "paidhours": ("attendance", "Attendance", "regular_paid_hours", "regular_paid_hours"),
    "othrs": ("attendance", "Attendance", "ot_hours", "ot_hours"),
    "othours": ("attendance", "Attendance", "ot_hours", "ot_hours"),
    "otherdeductions": ("deduction", "Attendance & Deduction", "total_additional_deductions", "total_additional_deductions"),
    "advance": ("deduction", "Attendance & Deduction", "advance", "advance"),
    "canteen": ("deduction", "Attendance & Deduction", "canteen", "canteen"),
    "da": ("salary_structure", "Salary Structure", "da", "da"),
    "siteallowance": ("salary_structure", "Salary Structure", "cca_site_allowance", "cca_site_allowance"),
    "ccasite": ("salary_structure", "Salary Structure", "cca_site_allowance", "cca_site_allowance"),
    "attbonus": ("salary_structure", "Salary Structure", "attendance_bonus", "attendance_bonus"),
}


def _norm_key(val: str) -> str:
    return "".join(ch for ch in str(val or "").lower() if ch.isalnum())


def normalize_ws_field_code(col: dict, idx: int = 0) -> str:
    code = (col.get("field_code") or "").strip().lower().replace(" ", "_")
    if code:
        return code
    label = (col.get("label") or f"ws_col_{idx + 1}").strip().lower()
    cleaned = "".join(ch if ch.isalnum() else "_" for ch in label).strip("_")
    while "__" in cleaned:
        cleaned = cleaned.replace("__", "_")
    return cleaned or f"ws_col_{idx + 1}"


def auto_map_wagesheet_columns(columns: list[dict]) -> list[dict]:
    """
    Auto-map unambiguous legacy headings to stable field codes and data sources,
    and flag unmapped/ambiguous columns instead of guessing.
    """
    mapped = []
    used_codes = set()
    for idx, raw in enumerate(columns or []):
        col = dict(raw)
        if not col.get("column_type"):
            norm = _norm_key(col.get("label", ""))
            grp_norm = _norm_key(col.get("group", ""))
            # Disambiguate Basic / HRA / Bonus (Rates vs Earnings) by group
            if norm == "basic" and "rate" in grp_norm:
                col.update({"column_type": "salary_structure", "data_source": "Salary Structure", "field_mapping": "basic", "field_code": "basic"})
            elif norm == "hra" and "rate" in grp_norm:
                col.update({"column_type": "salary_structure", "data_source": "Salary Structure", "field_mapping": "hra", "field_code": "hra"})
            elif norm == "bonus" and "rate" in grp_norm:
                col.update({"column_type": "salary_structure", "data_source": "Salary Structure", "field_mapping": "bonus", "field_code": "bonus"})
            elif norm in UNAMBIGUOUS_HEADING_MAP:
                ctype, dsrc, fmap, fcode = UNAMBIGUOUS_HEADING_MAP[norm]
                col.update({"column_type": ctype, "data_source": dsrc, "field_mapping": fmap, "field_code": fcode})
            else:
                col["mapping_status"] = "unmapped"
        else:
            if col.get("column_type") in ("employee_master", "salary_structure", "attendance", "deduction", "company_config", "statutory_config") and not col.get("field_mapping"):
                col["mapping_status"] = "unmapped"
            else:
                col["mapping_status"] = "mapped"

        base_code = normalize_ws_field_code(col, idx)
        final_code = base_code
        suffix = 2
        while final_code in used_codes:
            final_code = f"{base_code}_{suffix}"
            suffix += 1
        used_codes.add(final_code)
        col["field_code"] = final_code
        mapped.append(col)
    return mapped


def validate_wagesheet_template_columns(columns: list[dict]) -> list[dict]:
    """
    Validate Wage Sheet Template columns and calculated field formulas:
    - Unique field_code
    - Safe AST syntax
    - No unknown field codes
    - No self-references or circular dependencies
    - No division by zero on sample values
    """
    seen = set()
    normalized = []
    for idx, raw in enumerate(columns or []):
        col = dict(raw)
        code = normalize_ws_field_code(col, idx)
        if code in seen:
            raise FormulaValidationError(f"Duplicate internal field code '{code}'. Each column must have a unique field code.")
        seen.add(code)
        col["field_code"] = code
        normalized.append(col)

    known_vars = set(seen)
    for cat_items in STATIC_FIELD_CATALOG.values():
        for item in cat_items:
            known_vars.add(item["code"])

    calc_cols = [
        c for c in normalized
        if c.get("column_type") == "calculated" and c.get("status", "active") != "inactive"
    ]
    calc_codes = {c["field_code"] for c in calc_cols}
    deps_map: dict[str, set[str]] = {}

    for c in calc_cols:
        code = c["field_code"]
        expr = (c.get("formula_expression") or "").strip()
        if not expr:
            raise FormulaValidationError(f"Calculated column '{c.get('label', code)}' ({code}) requires a formula expression.")
        vars_used = extract_expression_variables(expr)
        if code in vars_used:
            raise FormulaValidationError(f"Self-referencing formula: '{code}' cannot reference itself.")
        unknown = sorted(v for v in vars_used if v not in known_vars)
        if unknown:
            raise FormulaValidationError(
                f"Formula in '{c.get('label', code)}' references unknown field code(s): {', '.join(unknown)}."
            )
        sample_ctx = {v: 26.0 for v in known_vars}
        safe_eval_expression(expr, sample_ctx)
        deps_map[code] = {v for v in vars_used if v in calc_codes}

    in_deg = {c: len(d) for c, d in deps_map.items()}
    rev = {c: [] for c in deps_map}
    for c, deps in deps_map.items():
        for d in deps:
            rev[d].append(c)

    queue = [c for c, deg in in_deg.items() if deg == 0]
    visited = 0
    while queue:
        curr = queue.pop(0)
        visited += 1
        for nxt in rev[curr]:
            in_deg[nxt] -= 1
            if in_deg[nxt] == 0:
                queue.append(nxt)

    if visited != len(deps_map):
        remaining = [c for c, deg in in_deg.items() if deg > 0]
        raise FormulaValidationError(
            f"Circular formula dependency detected among wage sheet fields: {', '.join(remaining)}."
        )

    return normalized


def _apply_ws_rounding(val: float, rounding_mode: str, precision: int = 2) -> float:
    d = Decimal(str(round(float(val or 0.0), 6)))
    if rounding_mode == "round":
        return float(d.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    if rounding_mode == "ceil":
        return float(d.quantize(Decimal("1"), rounding=ROUND_CEILING))
    if rounding_mode == "floor":
        return float(d.quantize(Decimal("1"), rounding=ROUND_FLOOR))
    if rounding_mode == "none":
        return float(d)
    q = Decimal("1") if precision == 0 else Decimal("0." + "0" * precision)
    return float(d.quantize(q, rounding=ROUND_HALF_UP))


def evaluate_wagesheet_row(
    columns: list[dict],
    emp_data: dict,
    salary_data: dict,
    att_data: dict,
    company_cfg: dict,
    statutory_cfg: dict,
    manual_inputs: dict | None = None,
) -> tuple[dict, list[str]]:
    """
    Evaluate all columns for a single employee row in dependency order,
    independently of display column order.
    """
    manual_inputs = manual_inputs or {}
    warnings: list[str] = []
    values: dict = {}

    # Seed numeric context with all available source fields
    num_ctx: dict[str, float] = {}
    for src_dict in (salary_data, att_data, company_cfg, statutory_cfg):
        for k, v in (src_dict or {}).items():
            try:
                num_ctx[k] = float(v or 0)
            except (TypeError, ValueError):
                pass

    active_cols = [c for c in columns if c.get("status", "active") != "inactive"]

    # Pass 1: Direct mappings & manual inputs
    for idx, col in enumerate(active_cols):
        code = normalize_ws_field_code(col, idx)
        ctype = col.get("column_type", "manual_input")
        fmap = col.get("field_mapping") or code
        dtype = col.get("data_type", "decimal")
        precision = int(col.get("decimal_precision") if col.get("decimal_precision") is not None else 2)
        rounding = col.get("rounding_method") or "two_decimals"

        if ctype == "auto_number":
            values[code] = ""
        elif ctype == "employee_master":
            values[code] = emp_data.get(fmap, "")
        elif ctype == "salary_structure":
            raw = salary_data.get(fmap, col.get("default_value", 0))
            val = _apply_ws_rounding(float(raw or 0), rounding, precision)
            values[code] = val
            num_ctx[code] = val
        elif ctype == "attendance":
            raw = att_data.get(fmap, col.get("default_value", 0))
            if dtype in ("text", "date"):
                values[code] = "" if raw is None else str(raw)
            else:
                val = _apply_ws_rounding(float(raw or 0), rounding, precision)
                values[code] = val
                num_ctx[code] = val
        elif ctype == "deduction":
            raw = att_data.get(fmap, col.get("default_value", 0))
            val = _apply_ws_rounding(float(raw or 0), rounding, precision)
            values[code] = val
            num_ctx[code] = val
        elif ctype == "company_config":
            raw = company_cfg.get(fmap, col.get("default_value", 0))
            val = _apply_ws_rounding(float(raw or 0), rounding, precision)
            values[code] = val
            num_ctx[code] = val
        elif ctype == "statutory_config":
            raw = statutory_cfg.get(fmap, col.get("default_value", 0))
            val = _apply_ws_rounding(float(raw or 0), rounding, precision)
            values[code] = val
            num_ctx[code] = val
        elif ctype == "manual_input":
            raw = manual_inputs.get(code, col.get("default_value", 0 if dtype in ("integer", "decimal", "currency") else ""))
            if dtype in ("integer", "decimal", "currency"):
                val = _apply_ws_rounding(float(raw or 0), rounding, precision)
                values[code] = int(val) if dtype == "integer" else val
                num_ctx[code] = val
            else:
                values[code] = "" if raw is None else str(raw)

    # Pass 2: Calculated columns in topological dependency order
    calc_cols = [c for c in active_cols if c.get("column_type") == "calculated"]
    calc_by_code = {normalize_ws_field_code(c): c for c in calc_cols}
    deps_map = {}
    for code, c in calc_by_code.items():
        expr = (c.get("formula_expression") or "").strip()
        vars_used = extract_expression_variables(expr) if expr else set()
        deps_map[code] = {v for v in vars_used if v in calc_by_code}

    in_deg = {c: len(d) for c, d in deps_map.items()}
    rev = {c: [] for c in calc_by_code}
    for c, deps in deps_map.items():
        for d in deps:
            rev[d].append(c)

    queue = [c for c, deg in in_deg.items() if deg == 0]
    while queue:
        code = queue.pop(0)
        c = calc_by_code[code]
        precision = int(c.get("decimal_precision") if c.get("decimal_precision") is not None else 2)
        rounding = c.get("rounding_method") or "two_decimals"
        expr = (c.get("formula_expression") or "0").strip()
        try:
            raw_val = safe_eval_expression(expr, num_ctx)
        except FormulaValidationError as exc:
            warnings.append(f"{c.get('label', code)}: {exc}")
            raw_val = 0.0
        val = _apply_ws_rounding(raw_val, rounding, precision)
        values[code] = val
        num_ctx[code] = val
        for nxt in rev[code]:
            in_deg[nxt] -= 1
            if in_deg[nxt] == 0:
                queue.append(nxt)

    return values, warnings


def _ws_col(code, label, group, color, ctype, dsrc, fmap="", dtype="currency", precision=2, rounding="two_decimals", formula="", width=115, align="right"):
    return {
        "id": f"ws_ref_{code}",
        "field_code": code,
        "label": label,
        "group": group,
        "color": color,
        "column_type": ctype,
        "data_source": dsrc,
        "field_mapping": fmap,
        "formula_expression": formula,
        "data_type": dtype,
        "decimal_precision": precision,
        "rounding_method": rounding,
        "default_value": "0" if dtype in ("integer", "decimal", "currency") else "",
        "required": False,
        "visible": True,
        "editable": ctype == "manual_input",
        "width": width,
        "text_align": align,
        "mapping_status": "mapped",
        "status": "active",
    }


ANANTAPUR_DUTY_WAGESHEET_COLUMNS = [
    # Member Details
    _ws_col("serial_no", "S.No", "Member Details", "#475569", "auto_number", "System", "serial_no", "integer", 0, "round", "", 70, "center"),
    _ws_col("employee_code", "EMP ID", "Member Details", "#475569", "employee_master", "Employee Master", "employee_code", "text", 0, "none", "", 115, "center"),
    _ws_col("hrms_id", "NEW HRMS ID", "Member Details", "#475569", "employee_master", "Employee Master", "hrms_id", "text", 0, "none", "", 120, "center"),
    _ws_col("employee_name", "NAME", "Member Details", "#475569", "employee_master", "Employee Master", "employee_name", "text", 0, "none", "", 190, "left"),
    _ws_col("gender", "GENDER", "Member Details", "#475569", "employee_master", "Employee Master", "gender", "text", 0, "none", "", 85, "center"),
    _ws_col("joining_date", "DOJ", "Member Details", "#475569", "employee_master", "Employee Master", "joining_date", "date", 0, "none", "", 105, "center"),
    _ws_col("uan_number", "UAN No", "Member Details", "#475569", "employee_master", "Employee Master", "uan_number", "text", 0, "none", "", 130, "center"),
    _ws_col("esic_number", "ESIC No", "Member Details", "#475569", "employee_master", "Employee Master", "esic_number", "text", 0, "none", "", 130, "center"),
    _ws_col("qualification", "Qualification", "Member Details", "#475569", "employee_master", "Employee Master", "qualification", "text", 0, "none", "", 120, "left"),
    _ws_col("category", "Category", "Member Details", "#475569", "employee_master", "Employee Master", "category", "text", 0, "none", "", 140, "left"),
    # Attendance
    _ws_col("actual_days", "Actual Days", "Attendance", "#2563eb", "attendance", "Attendance", "actual_days", "decimal", 2, "two_decimals", "", 95, "right"),
    _ws_col("paid_days", "Paid Days", "Attendance", "#2563eb", "attendance", "Attendance", "paid_days", "decimal", 2, "two_decimals", "", 95, "right"),
    _ws_col("regular_paid_hours", "Paid Hours", "Attendance", "#2563eb", "attendance", "Attendance", "regular_paid_hours", "decimal", 2, "two_decimals", "", 95, "right"),
    _ws_col("ot_hours", "OT Hours", "Attendance", "#2563eb", "attendance", "Attendance", "ot_hours", "decimal", 2, "two_decimals", "", 95, "right"),
    # Actual Salary
    _ws_col("basic", "Basic", "Actual Salary", "#d97706", "salary_structure", "Salary Structure", "basic"),
    _ws_col("da", "DA", "Actual Salary", "#d97706", "salary_structure", "Salary Structure", "da"),
    _ws_col("cca_site_allowance", "Site Allowance", "Actual Salary", "#d97706", "salary_structure", "Salary Structure", "cca_site_allowance"),
    _ws_col("actual_gross_salary", "Actual Gross Salary", "Actual Salary", "#d97706", "calculated", "Calculated", "", "currency", 2, "round", "basic + da + cca_site_allowance"),
    # Earned Salary
    _ws_col("earned_basic", "Earned Basic", "Earned Salary", "#059669", "calculated", "Calculated", "", "currency", 2, "round", "basic / actual_days * paid_days"),
    _ws_col("earned_da", "Earned DA", "Earned Salary", "#059669", "calculated", "Calculated", "", "currency", 2, "round", "da / actual_days * paid_days"),
    _ws_col("earned_site_allowance", "Earned Site Allow", "Earned Salary", "#059669", "calculated", "Calculated", "", "currency", 2, "round", "cca_site_allowance / actual_days * paid_days"),
    _ws_col("earned_gross_salary", "Earned Gross", "Earned Salary", "#059669", "calculated", "Calculated", "", "currency", 2, "round", "earned_basic + earned_da + earned_site_allowance"),
    # Additional Earnings
    _ws_col("earned_bonus", "Bonus (8.33%)", "Additional Earnings", "#0d9488", "calculated", "Calculated", "", "currency", 2, "round", "(basic + da) / actual_days * paid_days * 0.0833"),
    _ws_col("earned_leave", "Paid Leave (5%)", "Additional Earnings", "#0d9488", "calculated", "Calculated", "", "currency", 2, "round", "(basic + da) / actual_days * paid_days * 0.05"),
    _ws_col("gross_pay", "Gross Pay", "Additional Earnings", "#0d9488", "calculated", "Calculated", "", "currency", 2, "round", "earned_gross_salary + earned_bonus + earned_leave"),
    # OT Calculations (optional company-configurable divisors)
    _ws_col("ot_hourly_rate", "OT Hourly Rate", "OT & Hourly", "#0284c7", "calculated", "Calculated", "", "currency", 2, "two_decimals", "(basic + cca_site_allowance) / ot_day_divisor / standard_hours"),
    _ws_col("ot_payable", "OT Payable", "OT & Hourly", "#0284c7", "calculated", "Calculated", "", "currency", 2, "round", "ot_hours * ot_hourly_rate"),
    # Employer Billing
    _ws_col("er_pf", "Employer PF", "Employer Billing", "#7c3aed", "calculated", "Calculated", "", "currency", 2, "round", "MIN(earned_basic + earned_da, pf_wage_ceiling) * (employer_pf_pct / 100)"),
    _ws_col("er_esic", "Employer ESIC", "Employer Billing", "#7c3aed", "calculated", "Calculated", "", "currency", 2, "round", "IF(earned_gross_salary <= esic_wage_ceiling, earned_gross_salary * (employer_esic_pct / 100), 0)"),
    _ws_col("er_lwf", "Employer LWF", "Employer Billing", "#7c3aed", "statutory_config", "Statutory Configuration", "employer_lwf_amt"),
    _ws_col("er_uniform", "Uniform", "Employer Billing", "#7c3aed", "company_config", "Company Configuration", "uniform_charge"),
    _ws_col("billing_ctc", "CTC", "Employer Billing", "#7c3aed", "calculated", "Calculated", "", "currency", 2, "round", "gross_pay + er_pf + er_esic + er_lwf + er_uniform"),
    _ws_col("service_charges", "Service Charges", "Employer Billing", "#7c3aed", "calculated", "Calculated", "", "currency", 2, "round", "billing_ctc * (admin_charge_pct / 100)"),
    _ws_col("total_bill_amount", "Total Bill Amount", "Employer Billing", "#7c3aed", "calculated", "Calculated", "", "currency", 2, "round", "billing_ctc + service_charges"),
    # Employee Deductions
    _ws_col("ee_pf", "Employee PF", "Employee Deductions", "#e11d48", "calculated", "Calculated", "", "currency", 2, "round", "MIN(earned_basic + earned_da, pf_wage_ceiling) * (employee_pf_pct / 100)"),
    _ws_col("ee_esic", "Employee ESIC", "Employee Deductions", "#e11d48", "calculated", "Calculated", "", "currency", 2, "ceil", "IF(earned_gross_salary <= esic_wage_ceiling, earned_gross_salary * (employee_esic_pct / 100), 0)"),
    _ws_col("ee_lwf", "Employee LWF", "Employee Deductions", "#e11d48", "statutory_config", "Statutory Configuration", "employee_lwf_amt"),
    _ws_col("canteen_charges", "Canteen", "Employee Deductions", "#e11d48", "calculated", "Calculated", "", "currency", 2, "round", "paid_days * canteen_rate"),
    _ws_col("prof_tax", "Prof. Tax", "Employee Deductions", "#e11d48", "statutory_config", "Statutory Configuration", "professional_tax_amt"),
    _ws_col("total_additional_deductions", "Other Deductions", "Employee Deductions", "#e11d48", "deduction", "Attendance & Deduction", "total_additional_deductions"),
    _ws_col("total_deductions", "Total Deductions", "Employee Deductions", "#e11d48", "calculated", "Calculated", "", "currency", 2, "round", "ee_pf + ee_esic + ee_lwf + canteen_charges + prof_tax + total_additional_deductions"),
    _ws_col("net_pay", "Net Pay", "Employee Deductions", "#be123c", "calculated", "Calculated", "", "currency", 2, "round", "gross_pay + ot_payable - total_deductions"),
]
