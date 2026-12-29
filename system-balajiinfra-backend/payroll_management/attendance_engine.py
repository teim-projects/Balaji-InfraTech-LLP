from decimal import Decimal, ROUND_HALF_UP
from .statutory_engine import (
    FormulaValidationError,
    extract_expression_variables,
    safe_eval_expression,
)


ANANTAPUR_REFERENCE_COLUMNS = [
    {"id": "att_ref_1", "field_code": "serial_no", "label": "SR NO", "group": "Member Details", "column_type": "auto_number", "data_type": "integer", "field_mapping": "", "default_value": "", "decimal_precision": 0, "required": False, "visible": True, "editable": False, "width": 80, "color": "#475569", "font_color": "#ffffff", "font_size": 11, "text_align": "center", "status": "active", "formula_expression": ""},
    {"id": "att_ref_2", "field_code": "hrms_id", "label": "Gate No.", "group": "Member Details", "column_type": "employee_master", "data_type": "text", "field_mapping": "hrms_id", "default_value": "", "decimal_precision": 0, "required": False, "visible": True, "editable": False, "width": 110, "color": "#475569", "font_color": "#ffffff", "font_size": 11, "text_align": "center", "status": "active", "formula_expression": ""},
    {"id": "att_ref_3", "field_code": "employee_code", "label": "BALAJI EMP Code", "group": "Member Details", "column_type": "employee_master", "data_type": "text", "field_mapping": "balaji_emp_code", "default_value": "", "decimal_precision": 0, "required": True, "visible": True, "editable": False, "width": 140, "color": "#475569", "font_color": "#ffffff", "font_size": 11, "text_align": "center", "status": "active", "formula_expression": ""},
    {"id": "att_ref_4", "field_code": "employee_name", "label": "NAME", "group": "Member Details", "column_type": "employee_master", "data_type": "text", "field_mapping": "name", "default_value": "", "decimal_precision": 0, "required": True, "visible": True, "editable": False, "width": 200, "color": "#475569", "font_color": "#ffffff", "font_size": 11, "text_align": "left", "status": "active", "formula_expression": ""},
    {"id": "att_ref_5", "field_code": "paid_days", "label": "Paid Days", "group": "Attendance", "column_type": "manual_input", "data_type": "decimal", "field_mapping": "", "default_value": "0", "decimal_precision": 2, "required": True, "visible": True, "editable": True, "width": 110, "color": "#2563eb", "font_color": "#ffffff", "font_size": 11, "text_align": "right", "status": "active", "formula_expression": ""},
    {"id": "att_ref_6", "field_code": "duty_salary", "label": "8 Hrs", "group": "Salary", "column_type": "payroll_result", "data_type": "currency", "field_mapping": "", "default_value": "Pending Payroll", "decimal_precision": 2, "required": False, "visible": True, "editable": False, "width": 120, "color": "#059669", "font_color": "#ffffff", "font_size": 11, "text_align": "right", "status": "active", "formula_expression": ""},
    {"id": "att_ref_7", "field_code": "ot_hours", "label": "Paid OT Hours", "group": "Attendance", "column_type": "manual_input", "data_type": "decimal", "field_mapping": "", "default_value": "0", "decimal_precision": 2, "required": False, "visible": True, "editable": True, "width": 120, "color": "#2563eb", "font_color": "#ffffff", "font_size": 11, "text_align": "right", "status": "active", "formula_expression": ""},
    {"id": "att_ref_8", "field_code": "ot_salary", "label": "4 Hrs", "group": "Salary", "column_type": "payroll_result", "data_type": "currency", "field_mapping": "", "default_value": "Pending Payroll", "decimal_precision": 2, "required": False, "visible": True, "editable": False, "width": 120, "color": "#059669", "font_color": "#ffffff", "font_size": 11, "text_align": "right", "status": "active", "formula_expression": ""},
    {"id": "att_ref_9", "field_code": "total_salary", "label": "Total", "group": "Salary", "column_type": "payroll_result", "data_type": "currency", "field_mapping": "", "default_value": "Pending Payroll", "decimal_precision": 2, "required": False, "visible": True, "editable": False, "width": 130, "color": "#059669", "font_color": "#ffffff", "font_size": 11, "text_align": "right", "status": "active", "formula_expression": ""},
    {"id": "att_ref_10", "field_code": "other_deduction", "label": "Other", "group": "Deduction", "column_type": "manual_input", "data_type": "currency", "field_mapping": "", "default_value": "0", "decimal_precision": 2, "required": False, "visible": True, "editable": True, "width": 110, "color": "#e11d48", "font_color": "#ffffff", "font_size": 11, "text_align": "right", "status": "active", "formula_expression": ""},
    {"id": "att_ref_11", "field_code": "shoes_deduction", "label": "Shoes & T-Shirt", "group": "Deduction", "column_type": "manual_input", "data_type": "currency", "field_mapping": "", "default_value": "0", "decimal_precision": 2, "required": False, "visible": True, "editable": True, "width": 130, "color": "#e11d48", "font_color": "#ffffff", "font_size": 11, "text_align": "right", "status": "active", "formula_expression": ""},
    {"id": "att_ref_12", "field_code": "rashan", "label": "Rashan", "group": "Deduction", "column_type": "manual_input", "data_type": "currency", "field_mapping": "", "default_value": "0", "decimal_precision": 2, "required": False, "visible": True, "editable": True, "width": 110, "color": "#e11d48", "font_color": "#ffffff", "font_size": 11, "text_align": "right", "status": "active", "formula_expression": ""},
    {"id": "att_ref_13", "field_code": "room_rent", "label": "Room Rent", "group": "Deduction", "column_type": "manual_input", "data_type": "currency", "field_mapping": "", "default_value": "0", "decimal_precision": 2, "required": False, "visible": True, "editable": True, "width": 110, "color": "#e11d48", "font_color": "#ffffff", "font_size": 11, "text_align": "right", "status": "active", "formula_expression": ""},
    {"id": "att_ref_14", "field_code": "light_bill", "label": "Light Bill", "group": "Deduction", "column_type": "manual_input", "data_type": "currency", "field_mapping": "", "default_value": "0", "decimal_precision": 2, "required": False, "visible": True, "editable": True, "width": 110, "color": "#e11d48", "font_color": "#ffffff", "font_size": 11, "text_align": "right", "status": "active", "formula_expression": ""},
    {"id": "att_ref_15", "field_code": "lpg", "label": "LPG", "group": "Deduction", "column_type": "manual_input", "data_type": "currency", "field_mapping": "", "default_value": "0", "decimal_precision": 2, "required": False, "visible": True, "editable": True, "width": 110, "color": "#e11d48", "font_color": "#ffffff", "font_size": 11, "text_align": "right", "status": "active", "formula_expression": ""},
    {"id": "att_ref_16", "field_code": "total_deduction", "label": "Total Deduction", "group": "Deduction", "column_type": "calculated", "data_type": "currency", "field_mapping": "", "default_value": "0", "decimal_precision": 2, "required": False, "visible": True, "editable": False, "width": 135, "color": "#be123c", "font_color": "#ffffff", "font_size": 11, "text_align": "right", "status": "active", "formula_expression": "other_deduction + shoes_deduction + rashan + room_rent + light_bill + lpg"},
    {"id": "att_ref_17", "field_code": "net_salary", "label": "Net Salary", "group": "Payment", "column_type": "payroll_result", "data_type": "currency", "field_mapping": "", "default_value": "Pending Payroll", "decimal_precision": 2, "required": False, "visible": True, "editable": False, "width": 135, "color": "#7c3aed", "font_color": "#ffffff", "font_size": 11, "text_align": "right", "status": "active", "formula_expression": ""},
]

POLICY_BASE_VARIABLES = {
    "standard_hours",
    "canteen_rate",
    "monthly_threshold",
    "extra_day_ot_factor",
    "default_calculation_days",
}


def normalize_field_code(col: dict, idx: int = 0) -> str:
    code = (col.get("field_code") or "").strip().lower().replace(" ", "_")
    if code:
        return code
    label = (col.get("label") or f"col_{idx + 1}").strip().lower()
    cleaned = "".join(ch if ch.isalnum() else "_" for ch in label).strip("_")
    while "__" in cleaned:
        cleaned = cleaned.replace("__", "_")
    return cleaned or f"col_{idx + 1}"


def infer_attendance_column_metadata(columns: list[dict]) -> list[dict]:
    """
    Ensure legacy or quick-added attendance columns (that defaulted to manual_input/decimal)
    get accurate column_type, data_type, and field_mapping for known headings.
    """
    result = []
    for idx, raw in enumerate(columns or []):
        col = dict(raw)
        norm = "".join(ch for ch in str(col.get("label") or "").lower() if ch.isalnum())
        ctype = col.get("column_type")
        fmap = col.get("field_mapping") or ""

        # Only infer if column_type is missing or was defaulted to manual_input without field_mapping
        if not ctype or (ctype == "manual_input" and not fmap):
            if norm in ("srno", "sno", "serialno"):
                col.update({"column_type": "auto_number", "data_type": "integer", "editable": False, "default_value": ""})
            elif norm in ("gateno", "hrmsid", "gate", "biometricid"):
                col.update({"column_type": "employee_master", "data_type": "text", "field_mapping": "hrms_id", "default_value": "", "editable": False})
            elif norm in ("balajiempcode", "empcode", "employeecode", "empid"):
                col.update({"column_type": "employee_master", "data_type": "text", "field_mapping": "balaji_emp_code", "default_value": "", "editable": True})
            elif norm in ("name", "employeename", "fullname"):
                col.update({"column_type": "employee_master", "data_type": "text", "field_mapping": "name", "default_value": "", "editable": False})
            elif norm in ("department", "designation", "category"):
                col.update({"column_type": "employee_master", "data_type": "text", "field_mapping": norm, "default_value": "", "editable": False})
            elif norm in ("8hrs", "4hrs", "dutysalary", "otsalary", "netsalary"):
                col.update({"column_type": "payroll_result", "data_type": "currency", "default_value": "Pending Payroll", "editable": False})
            elif norm in ("remark", "remarks"):
                col.update({"data_type": "text", "default_value": ""})
        elif ctype == "employee_master":
            col["data_type"] = "text"
            if str(col.get("default_value") or "") == "0":
                col["default_value"] = ""

        col["field_code"] = normalize_field_code(col, idx)
        result.append(col)
    return result


def validate_attendance_template_columns(columns: list[dict]) -> list[dict]:
    """
    Validate all columns and calculated field formulas in an attendance template:
    - Unique field_code
    - Safe AST syntax
    - No unknown field codes
    - No self-references or circular dependencies
    - No division by zero on sample data
    """
    seen_codes = set()
    normalized_cols = []
    for idx, raw_col in enumerate(columns or []):
        col = dict(raw_col)
        code = normalize_field_code(col, idx)
        if code in seen_codes:
            raise FormulaValidationError(f"Duplicate internal field code '{code}'. Each column must have a unique field code.")
        seen_codes.add(code)
        col["field_code"] = code
        normalized_cols.append(col)

    known_vars = seen_codes | POLICY_BASE_VARIABLES
    calc_cols = [
        c for c in normalized_cols
        if c.get("column_type") == "calculated" and c.get("status", "active") != "inactive"
    ]

    deps_map: dict[str, set[str]] = {}
    for c in calc_cols:
        code = c["field_code"]
        expr = (c.get("formula_expression") or "").strip()
        if not expr:
            raise FormulaValidationError(f"Calculated field '{c.get('label', code)}' ({code}) requires a formula expression.")
        vars_used = extract_expression_variables(expr)
        if code in vars_used:
            raise FormulaValidationError(f"Self-referencing formula: '{code}' cannot reference itself.")
        unknown = sorted(v for v in vars_used if v not in known_vars)
        if unknown:
            raise FormulaValidationError(
                f"Formula in '{c.get('label', code)}' references unknown field code(s): {', '.join(unknown)}."
            )
        # Test evaluation on sample values to catch division by zero
        sample_ctx = {v: 10.0 for v in known_vars}
        safe_eval_expression(expr, sample_ctx)
        deps_map[code] = {v for v in vars_used if v in {cc["field_code"] for cc in calc_cols}}

    # Topological sort to detect circular dependencies
    in_degree = {c: len(deps) for c, deps in deps_map.items()}
    rev_adj = {c: [] for c in deps_map}
    for c, deps in deps_map.items():
        for d in deps:
            rev_adj[d].append(c)

    queue = [c for c, deg in in_degree.items() if deg == 0]
    visited = 0
    while queue:
        curr = queue.pop(0)
        visited += 1
        for nxt in rev_adj[curr]:
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                queue.append(nxt)

    if visited != len(deps_map):
        remaining = [c for c, deg in in_degree.items() if deg > 0]
        raise FormulaValidationError(
            f"Circular formula dependency detected among attendance fields: {', '.join(remaining)}."
        )

    return normalized_cols


def evaluate_attendance_row(
    columns: list[dict],
    row_values: dict,
    employee_data: dict | None = None,
    company_policy: dict | None = None,
    overrides: dict | None = None,
) -> tuple[dict, list[str]]:
    """
    Validate and evaluate a single attendance row against the company's template columns.
    Returns (evaluated_values, validation_errors).
    """
    employee_data = employee_data or {}
    company_policy = company_policy or {}
    overrides = overrides or {}
    errors: list[str] = []

    values = dict(row_values or {})

    # Seed policy & employee salary variables in numeric context
    num_ctx: dict[str, float] = {
        "standard_hours": float(company_policy.get("standard_hours", 8.0)),
        "canteen_rate": float(company_policy.get("canteen_rate", 15.0)),
        "monthly_threshold": float(company_policy.get("monthly_threshold", 26.0)),
        "extra_day_ot_factor": float(company_policy.get("extra_day_ot_factor", 8.0)),
        "default_calculation_days": float(employee_data.get("calculation_days") or 27),
    }
    for s_key in (
        "basic",
        "hra",
        "da",
        "cca_site_allowance",
        "transport_allowance",
        "transport",
        "attendance_bonus",
        "bonus",
        "leave_encashment",
        "gross_salary",
        "ctc",
        "calculation_days",
    ):
        if employee_data.get(s_key) is not None and employee_data.get(s_key) != "":
            try:
                num_ctx[s_key] = float(employee_data[s_key])
            except (TypeError, ValueError):
                pass

    active_cols = [c for c in infer_attendance_column_metadata(columns) if c.get("status", "active") != "inactive"]

    # Pass 1: Populate Employee Master, Company Config, Payroll Result, and validate Manual Input
    for idx, col in enumerate(active_cols):
        code = normalize_field_code(col, idx)
        ctype = col.get("column_type", "manual_input")
        dtype = col.get("data_type", "decimal")
        precision = int(col.get("decimal_precision") if col.get("decimal_precision") is not None else 2)

        if ctype == "employee_master":
            mapping = col.get("field_mapping") or code
            alias_map = {
                "employee_code": "balaji_emp_code",
                "emp_code": "balaji_emp_code",
                "gate_no": "hrms_id",
                "employee_name": "name",
                "full_name": "name",
            }
            resolved_key = alias_map.get(mapping, mapping)
            val = employee_data.get(resolved_key)
            if val is None or str(val).strip() == "":
                val = employee_data.get(mapping)
            if val is None or str(val).strip() == "":
                val = values.get(code, "")
            # Preserve identifiers as strings; never coerce missing text to 0
            values[code] = "" if val is None else str(val)
        elif ctype == "company_config":
            mapping = col.get("field_mapping") or code
            val = company_policy.get(mapping, values.get(code, col.get("default_value", "")))
            values[code] = val
            try:
                num_ctx[code] = float(val or 0)
            except (TypeError, ValueError):
                num_ctx[code] = 0.0
        elif ctype == "payroll_result":
            values[code] = "Pending Payroll"
        elif ctype == "manual_input":
            raw_val = values.get(code)
            is_missing = raw_val is None or str(raw_val).strip() == ""
            if is_missing:
                if col.get("required") and (col.get("default_value") is None or str(col.get("default_value")).strip() == ""):
                    errors.append(f"Missing required field '{col.get('label', code)}'.")
                raw_val = col.get("default_value", 0 if dtype in ("integer", "decimal", "currency") else "")

            if dtype in ("integer", "decimal", "currency"):
                if raw_val is None or str(raw_val).strip() == "":
                    num_val = 0.0
                    values[code] = 0.0
                else:
                    try:
                        num_val = float(raw_val)
                    except (TypeError, ValueError):
                        errors.append(f"Invalid numeric value '{raw_val}' for '{col.get('label', code)}'.")
                        num_val = 0.0
                    if num_val < 0:
                        errors.append(f"Negative value not allowed for '{col.get('label', code)}'.")
                    if code in ("paid_days", "mandays") and num_val > 31:
                        errors.append(f"Paid days ({num_val}) cannot exceed 31 days in a billing period.")
                    d = Decimal(str(round(num_val, 6)))
                    q = Decimal("1") if dtype == "integer" or precision == 0 else Decimal("1." + "0" * precision).normalize()
                    if precision > 0 and dtype != "integer":
                        q = Decimal("0." + "0" * precision)
                    num_val = float(d.quantize(q, rounding=ROUND_HALF_UP))
                    values[code] = int(num_val) if dtype == "integer" else num_val
                num_ctx[code] = num_val
            else:
                values[code] = "" if raw_val is None else str(raw_val)

    # Pass 2: Evaluate Calculated Fields in topological order
    calc_cols = [c for c in active_cols if c.get("column_type") == "calculated"]
    calc_by_code = {normalize_field_code(c): c for c in calc_cols}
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
        if code in overrides and overrides[code] not in (None, ""):
            val = float(overrides[code])
        else:
            expr = (c.get("formula_expression") or "0").strip()
            try:
                val = safe_eval_expression(expr, num_ctx)
            except FormulaValidationError as exc:
                errors.append(f"Formula error in '{c.get('label', code)}': {exc}")
                val = 0.0
        q = Decimal("1") if precision == 0 else Decimal("0." + "0" * precision)
        val = float(Decimal(str(round(val, 6))).quantize(q, rounding=ROUND_HALF_UP))
        values[code] = val
        num_ctx[code] = val
        for nxt in rev[code]:
            in_deg[nxt] -= 1
            if in_deg[nxt] == 0:
                queue.append(nxt)

    return values, errors
