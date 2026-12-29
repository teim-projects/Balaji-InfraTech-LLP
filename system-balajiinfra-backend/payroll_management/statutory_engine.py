import ast
import math
from decimal import Decimal, ROUND_HALF_UP, ROUND_CEILING, ROUND_FLOOR


def _if_func(cond, true_val, false_val):
    return true_val if bool(cond) else false_val


SAFE_FUNCTIONS = {
    "min": min,
    "MIN": min,
    "max": max,
    "MAX": max,
    "round": round,
    "ROUND": round,
    "abs": abs,
    "ABS": abs,
    "ceil": math.ceil,
    "CEIL": math.ceil,
    "floor": math.floor,
    "FLOOR": math.floor,
    "if": _if_func,
    "IF": _if_func,
}

ALLOWED_AST_NODES = (
    ast.Expression,
    ast.BinOp,
    ast.UnaryOp,
    ast.Compare,
    ast.BoolOp,
    ast.IfExp,
    ast.Call,
    ast.Name,
    ast.Load,
    ast.Constant,
    ast.Add,
    ast.Sub,
    ast.Mult,
    ast.Div,
    ast.FloorDiv,
    ast.Mod,
    ast.Pow,
    ast.USub,
    ast.UAdd,
    ast.And,
    ast.Or,
    ast.Not,
    ast.Eq,
    ast.NotEq,
    ast.Lt,
    ast.LtE,
    ast.Gt,
    ast.GtE,
)


class FormulaValidationError(ValueError):
    """Raised when a formula expression is invalid, unsafe, or has circular dependencies."""


def extract_expression_variables(expr: str) -> set[str]:
    """Parse an expression safely and return all referenced variable names."""
    if not expr or not str(expr).strip():
        return set()
    try:
        tree = ast.parse(str(expr).strip(), mode="eval")
    except SyntaxError as exc:
        raise FormulaValidationError(f"Invalid formula syntax in '{expr}': {exc.msg}") from exc

    variables = set()
    for node in ast.walk(tree):
        if not isinstance(node, ALLOWED_AST_NODES):
            raise FormulaValidationError(
                f"Disallowed construct '{type(node).__name__}' in formula '{expr}'."
            )
        if isinstance(node, ast.Call):
            if not isinstance(node.func, ast.Name) or node.func.id not in SAFE_FUNCTIONS:
                func_name = getattr(node.func, "id", type(node.func).__name__)
                raise FormulaValidationError(
                    f"Function '{func_name}' is not allowed in formulas. Allowed: {', '.join(sorted(SAFE_FUNCTIONS))}."
                )
        elif isinstance(node, ast.Name):
            if node.id not in SAFE_FUNCTIONS and node.id not in ("True", "False"):
                variables.add(node.id)
    return variables


def _eval_ast_node(node: ast.AST, context: dict[str, float]):
    if isinstance(node, ast.Expression):
        return _eval_ast_node(node.body, context)
    if isinstance(node, ast.Constant):
        if isinstance(node.value, (int, float, bool)):
            return node.value
        raise FormulaValidationError(f"Unsupported constant type: {type(node.value).__name__}")
    if isinstance(node, ast.Name):
        if node.id in context:
            return context[node.id]
        return 0.0
    if isinstance(node, ast.UnaryOp):
        val = _eval_ast_node(node.operand, context)
        if isinstance(node.op, ast.USub):
            return -val
        if isinstance(node.op, ast.UAdd):
            return +val
        if isinstance(node.op, ast.Not):
            return not bool(val)
    if isinstance(node, ast.BinOp):
        left = float(_eval_ast_node(node.left, context))
        right = float(_eval_ast_node(node.right, context))
        if isinstance(node.op, ast.Add):
            return left + right
        if isinstance(node.op, ast.Sub):
            return left - right
        if isinstance(node.op, ast.Mult):
            return left * right
        if isinstance(node.op, ast.Div):
            if right == 0:
                raise FormulaValidationError("Division by zero in formula expression.")
            return left / right
        if isinstance(node.op, ast.FloorDiv):
            if right == 0:
                raise FormulaValidationError("Floor division by zero in formula expression.")
            return left // right
        if isinstance(node.op, ast.Mod):
            if right == 0:
                raise FormulaValidationError("Modulo by zero in formula expression.")
            return left % right
        if isinstance(node.op, ast.Pow):
            if abs(right) > 10:
                raise FormulaValidationError("Exponent magnitude cannot exceed 10.")
            return left ** right
    if isinstance(node, ast.BoolOp):
        if isinstance(node.op, ast.And):
            return all(bool(_eval_ast_node(v, context)) for v in node.values)
        if isinstance(node.op, ast.Or):
            return any(bool(_eval_ast_node(v, context)) for v in node.values)
    if isinstance(node, ast.Compare):
        left = _eval_ast_node(node.left, context)
        for op, comparator in zip(node.ops, node.comparators):
            right = _eval_ast_node(comparator, context)
            ok = False
            if isinstance(op, ast.Eq):
                ok = left == right
            elif isinstance(op, ast.NotEq):
                ok = left != right
            elif isinstance(op, ast.Lt):
                ok = left < right
            elif isinstance(op, ast.LtE):
                ok = left <= right
            elif isinstance(op, ast.Gt):
                ok = left > right
            elif isinstance(op, ast.GtE):
                ok = left >= right
            if not ok:
                return False
            left = right
        return True
    if isinstance(node, ast.IfExp):
        cond = bool(_eval_ast_node(node.test, context))
        return _eval_ast_node(node.body if cond else node.orelse, context)
    if isinstance(node, ast.Call):
        func = SAFE_FUNCTIONS[node.func.id]
        args = [_eval_ast_node(arg, context) for arg in node.args]
        return func(*args)
    raise FormulaValidationError(f"Unsupported AST node: {type(node).__name__}")


def safe_eval_expression(expr: str, context: dict[str, float]) -> float:
    """Safely evaluate a validated arithmetic/conditional expression."""
    if not expr or not str(expr).strip():
        return 0.0
    extract_expression_variables(expr)
    tree = ast.parse(str(expr).strip(), mode="eval")
    result = _eval_ast_node(tree, context)
    if isinstance(result, bool):
        return 1.0 if result else 0.0
    return float(result or 0.0)


def safe_eval_condition(expr: str, context: dict[str, float]) -> bool:
    """Safely evaluate a boolean eligibility or conditional expression."""
    if not expr or not str(expr).strip():
        return True
    extract_expression_variables(expr)
    tree = ast.parse(str(expr).strip(), mode="eval")
    return bool(_eval_ast_node(tree, context))


def validate_formula_expression(
    expr: str,
    known_variables: set[str] | None = None,
    self_code: str | None = None,
    sample_context: dict[str, float] | None = None,
) -> dict:
    """Validate syntax, allowed constructs, unknown variables, self-reference, and sample evaluation."""
    if not expr or not str(expr).strip():
        raise FormulaValidationError("Formula expression cannot be empty.")

    variables = extract_expression_variables(expr)
    if self_code and self_code in variables:
        raise FormulaValidationError(f"Self-referencing formula: '{self_code}' cannot reference itself.")

    if known_variables is not None:
        unknown = sorted(v for v in variables if v not in known_variables)
        if unknown:
            raise FormulaValidationError(
                f"Unknown component or variable(s): {', '.join(unknown)}."
            )

    ctx = {v: 1000.0 for v in (known_variables or variables)}
    if sample_context:
        ctx.update(sample_context)
    preview_val = safe_eval_expression(expr, ctx)
    return {"valid": True, "variables": sorted(variables), "preview_value": round(preview_val, 2)}


def apply_rounding(value: float, rounding_mode: str) -> float:
    """Apply configured rounding mode to a numeric value."""
    d = Decimal(str(round(float(value or 0.0), 6)))
    if rounding_mode == "round":
        return float(d.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    if rounding_mode == "ceil":
        return float(d.quantize(Decimal("1"), rounding=ROUND_CEILING))
    if rounding_mode == "floor":
        return float(d.quantize(Decimal("1"), rounding=ROUND_FLOOR))
    if rounding_mode == "two_decimals":
        return float(d.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
    return float(d)


def topological_sort_components(components: list[dict]) -> list[dict]:
    """
    Validate and order components so dependencies are evaluated first.
    Raises FormulaValidationError on circular dependencies.
    """
    by_code = {c["code"]: c for c in components}
    deps_map: dict[str, set[str]] = {}

    for comp in components:
        code = comp["code"]
        deps = set()
        mode = comp.get("calculation_mode", "fixed")
        if mode == "percentage" and comp.get("calculation_base"):
            deps |= extract_expression_variables(comp["calculation_base"])
        elif mode == "formula" and comp.get("formula_expression"):
            deps |= extract_expression_variables(comp["formula_expression"])
        elif mode == "conditional":
            deps |= extract_expression_variables(comp.get("condition_expression", ""))
            deps |= extract_expression_variables(comp.get("true_expression", ""))
            deps |= extract_expression_variables(comp.get("false_expression", ""))

        # Keep only dependencies that are defined components (ignore self-ref handled as cycle)
        if code in deps:
            raise FormulaValidationError(f"Circular dependency: '{code}' cannot reference itself.")
        deps_map[code] = {d for d in deps if d in by_code}

    in_degree = {code: len(deps) for code, deps in deps_map.items()}
    reverse_adj: dict[str, list[str]] = {code: [] for code in by_code}
    for code, deps in deps_map.items():
        for dep in deps:
            reverse_adj[dep].append(code)

    queue = sorted(
        [code for code, deg in in_degree.items() if deg == 0],
        key=lambda c: by_code[c].get("sort_order", 0),
    )
    ordered = []

    while queue:
        current = queue.pop(0)
        ordered.append(by_code[current])
        for nxt in reverse_adj[current]:
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                queue.append(nxt)
                queue.sort(key=lambda c: by_code[c].get("sort_order", 0))

    if len(ordered) != len(components):
        remaining = [c for c, deg in in_degree.items() if deg > 0]
        raise FormulaValidationError(
            f"Circular formula dependency detected among components: {', '.join(remaining)}."
        )
    return ordered


def calculate_nominal_salary_structure(
    category_data: dict,
    salary_components: list[dict],
    statutory_rules: list[dict],
    manual_inputs: dict | None = None,
    overrides: dict | None = None,
) -> dict:
    """
    Calculate a complete nominal monthly salary structure for a category/employee
    using company salary components (with category overrides) and statutory rules.
    """
    manual_inputs = manual_inputs or {}
    overrides = overrides or {}

    other_allowances = category_data.get("other_fixed_allowances") or {}
    calculation_days = int(
        manual_inputs.get("calculation_days")
        or category_data.get("default_calculation_days")
        or 27
    )

    # Seed base context from category fixed values
    context: dict[str, float] = {
        "calculation_days": float(calculation_days),
        "standard_working_hours": float(category_data.get("standard_working_hours") or 8.0),
        "basic": float(category_data.get("basic_salary") or 0),
        "da": float(category_data.get("da") or 0),
        "cca_site_allowance": float(category_data.get("cca_site_allowance") or 0),
        "attendance_bonus": float(category_data.get("attendance_bonus_default") or 0),
        "transport": float(category_data.get("transport_allowance") or 0),
        "uniform_shoes": float(other_allowances.get("uniform_shoes", 300) or 0),
        "leave_encashment_ref": float(other_allowances.get("leave_encashment_ref", 0) or 0),
    }

    # Include any custom fixed allowances from category
    for k, v in other_allowances.items():
        if k not in context:
            try:
                context[k] = float(v or 0)
            except (TypeError, ValueError):
                pass

    enabled_components = [c for c in salary_components if c.get("is_enabled", True)]
    ordered_components = topological_sort_components(enabled_components)

    # Evaluate non-summary components first, then summary (gross_salary, ctc)
    # unless explicitly ordered by dependencies.
    component_results: dict[str, dict] = {}
    deferred_summary = []

    def _eval_component(comp: dict):
        code = comp["code"]
        mode = comp.get("calculation_mode", "fixed")
        rounding = comp.get("rounding_mode", "two_decimals")

        if code in overrides and overrides[code] not in (None, ""):
            raw_val = float(overrides[code])
            val = apply_rounding(raw_val, rounding)
            context[code] = val
            component_results[code] = {
                "code": code,
                "name": comp["name"],
                "amount": val,
                "calculation_mode": mode,
                "is_overridden": True,
                "is_enabled": True,
                "include_in_gross": comp.get("include_in_gross", False),
                "include_in_ctc": comp.get("include_in_ctc", False),
                "is_custom": comp.get("is_custom", False),
            }
            return

        if mode == "manual":
            raw_val = float(manual_inputs.get(code) if manual_inputs.get(code) not in (None, "") else comp.get("fixed_amount") or 0)
        elif mode == "category_fixed":
            if code in ("basic", "da", "cca_site_allowance", "attendance_bonus", "transport", "uniform_shoes"):
                raw_val = context.get(code, 0.0)
            elif code == "leave_encashment" and other_allowances.get("leave_encashment_ref") not in (None, ""):
                raw_val = float(other_allowances.get("leave_encashment_ref") or 0)
            elif code in other_allowances:
                raw_val = float(other_allowances.get(code) or 0)
            else:
                raw_val = float(comp.get("fixed_amount") or 0)
        elif mode == "fixed":
            raw_val = float(comp.get("fixed_amount") or 0)
        elif mode == "percentage":
            base_expr = comp.get("calculation_base") or "basic"
            base_val = safe_eval_expression(base_expr, context)
            pct = float(comp.get("percentage") or 0)
            raw_val = base_val * (pct / 100.0)
        elif mode == "formula":
            expr = comp.get("formula_expression") or "0"
            raw_val = safe_eval_expression(expr, context)
        elif mode == "conditional":
            cond = safe_eval_condition(comp.get("condition_expression") or "True", context)
            branch_expr = comp.get("true_expression") if cond else comp.get("false_expression")
            raw_val = safe_eval_expression(branch_expr or "0", context)
        else:
            raw_val = float(comp.get("fixed_amount") or 0)

        val = apply_rounding(raw_val, rounding)
        if comp.get("min_limit") is not None:
            val = max(val, float(comp["min_limit"]))
        if comp.get("max_limit") is not None:
            val = min(val, float(comp["max_limit"]))
        context[code] = val

        source_label = "Category Override" if comp.get("_is_override") else "Company Default"
        if mode == "category_fixed":
            source_label = "Category Fixed"
        elif mode == "manual":
            source_label = "Manual Input"

        if mode == "percentage":
            formula_display = f"{comp.get('percentage', 0)}% of {comp.get('calculation_base') or 'basic'}"
            configured_rate = f"{comp.get('percentage', 0)}%"
        elif mode == "formula":
            formula_display = comp.get("formula_expression") or "0"
            configured_rate = "Formula"
        elif mode == "conditional":
            formula_display = f"IF({comp.get('condition_expression')}, {comp.get('true_expression')}, {comp.get('false_expression')})"
            configured_rate = "Conditional"
        elif mode == "fixed":
            formula_display = f"Fixed ₹{comp.get('fixed_amount', 0)}"
            configured_rate = f"₹{comp.get('fixed_amount', 0)}"
        else:
            formula_display = source_label
            configured_rate = f"₹{val}"

        component_results[code] = {
            "code": code,
            "name": comp["name"],
            "amount": val,
            "calculation_mode": mode,
            "source": source_label,
            "formula_display": formula_display,
            "configured_rate": configured_rate,
            "rounding_mode": rounding,
            "is_overridden": False,
            "is_enabled": True,
            "include_in_gross": comp.get("include_in_gross", False),
            "include_in_ctc": comp.get("include_in_ctc", False),
            "is_custom": comp.get("is_custom", False),
        }

    for comp in ordered_components:
        if comp["code"] in ("gross_salary", "ctc"):
            deferred_summary.append(comp)
        else:
            _eval_component(comp)

    # Ensure gross_salary is evaluated before statutory rules & ctc
    gross_comp = next((c for c in deferred_summary if c["code"] == "gross_salary"), None)
    if gross_comp:
        # If gross_salary uses formula_expression, evaluate; otherwise sum include_in_gross components
        if gross_comp.get("calculation_mode") in ("formula", "conditional") and gross_comp.get("formula_expression"):
            _eval_component(gross_comp)
        else:
            gross_sum = sum(
                component_results[c["code"]]["amount"]
                for c in ordered_components
                if c["code"] not in ("gross_salary", "ctc")
                and c.get("include_in_gross", False)
                and c["code"] in component_results
            )
            val = apply_rounding(gross_sum, gross_comp.get("rounding_mode", "round"))
            context["gross_salary"] = val
            component_results["gross_salary"] = {
                "code": "gross_salary",
                "name": gross_comp["name"],
                "amount": val,
                "calculation_mode": gross_comp.get("calculation_mode", "formula"),
                "is_overridden": False,
                "is_enabled": True,
                "include_in_gross": False,
                "include_in_ctc": True,
                "is_custom": False,
            }

    # Evaluate nominal statutory contributions (employee & employer)
    statutory_results: dict[str, dict] = {}
    employer_ctc_statutory_sum = 0.0
    employee_deductions_sum = 0.0

    for rule in statutory_rules:
        if not rule.get("is_enabled", True):
            continue
        r_code = rule["code"]
        elig_expr = rule.get("eligibility_condition") or ""
        is_eligible = safe_eval_condition(elig_expr, context) if elig_expr.strip() else True

        base_expr = rule.get("calculation_base") or "basic"
        base_val = safe_eval_expression(base_expr, context)

        if rule.get("min_wage_threshold") is not None and base_val < float(rule["min_wage_threshold"]):
            is_eligible = False

        if not is_eligible:
            val = 0.0
        else:
            if rule.get("wage_ceiling") is not None:
                base_val = min(base_val, float(rule["wage_ceiling"]))

            r_mode = rule.get("calculation_mode", "percentage")
            if r_mode == "slab" and rule.get("slabs"):
                raw_val = 0.0
                for slab in (rule.get("slabs") or []):
                    s_min = float(slab.get("min") or 0)
                    s_max = float(slab["max"]) if slab.get("max") not in (None, "") else None
                    if base_val >= s_min and (s_max is None or base_val <= s_max):
                        raw_val = float(slab.get("amount") or 0)
                        break
            elif r_mode == "fixed":
                raw_val = float(rule.get("fixed_amount") or 0)
            elif r_mode == "formula":
                raw_val = safe_eval_expression(rule.get("formula_expression") or "0", {**context, "base": base_val})
            elif r_mode == "conditional":
                cond = safe_eval_condition(rule.get("eligibility_condition") or "True", context)
                raw_val = safe_eval_expression(rule.get("formula_expression") or "0", {**context, "base": base_val}) if cond else 0.0
            else:
                pct = float(rule.get("percentage") or 0)
                raw_val = base_val * (pct / 100.0)

            if rule.get("max_contribution_limit") is not None:
                raw_val = min(raw_val, float(rule["max_contribution_limit"]))

            val = apply_rounding(raw_val, rule.get("rounding_mode", "two_decimals"))

        context[r_code] = val
        statutory_results[r_code] = {
            "code": r_code,
            "name": rule["name"],
            "contribution_side": rule.get("contribution_side", "employee"),
            "amount": val,
            "eligible": is_eligible,
            "include_in_ctc": rule.get("include_in_ctc", False),
        }

        if rule.get("contribution_side") == "employer" and rule.get("include_in_ctc", False):
            employer_ctc_statutory_sum += val
        elif rule.get("contribution_side") == "employee":
            employee_deductions_sum += val

    # Evaluate services_7 if present or CTC
    ctc_comp = next((c for c in deferred_summary if c["code"] == "ctc"), None)
    if ctc_comp:
        if ctc_comp.get("code") in overrides and overrides[ctc_comp["code"]] not in (None, ""):
            ctc_val = apply_rounding(float(overrides[ctc_comp["code"]]), ctc_comp.get("rounding_mode", "two_decimals"))
        elif ctc_comp.get("calculation_mode") in ("formula", "conditional") and ctc_comp.get("formula_expression"):
            ctc_val = apply_rounding(
                safe_eval_expression(ctc_comp["formula_expression"], context),
                ctc_comp.get("rounding_mode", "two_decimals"),
            )
        else:
            extra_ctc = sum(
                component_results[c["code"]]["amount"]
                for c in ordered_components
                if c["code"] not in ("gross_salary", "ctc")
                and c.get("include_in_ctc", False)
                and not c.get("include_in_gross", False)
                and c["code"] in component_results
            )
            ctc_val = apply_rounding(
                context.get("gross_salary", 0.0) + extra_ctc + employer_ctc_statutory_sum,
                ctc_comp.get("rounding_mode", "two_decimals"),
            )

        context["ctc"] = ctc_val
        component_results["ctc"] = {
            "code": "ctc",
            "name": ctc_comp["name"],
            "amount": ctc_val,
            "calculation_mode": ctc_comp.get("calculation_mode", "formula"),
            "is_overridden": ctc_comp["code"] in overrides,
            "is_enabled": True,
            "include_in_gross": False,
            "include_in_ctc": False,
            "is_custom": False,
        }

    gross_val = context.get("gross_salary", 0.0)
    ctc_val = context.get("ctc", 0.0)
    per_day_ctc = apply_rounding(ctc_val / calculation_days, "two_decimals") if calculation_days > 0 else 0.0

    return {
        "calculation_days": calculation_days,
        "components": component_results,
        "statutory": statutory_results,
        "gross_salary": gross_val,
        "ctc": ctc_val,
        "per_day_ctc": per_day_ctc,
        "total_employee_statutory": apply_rounding(employee_deductions_sum, "two_decimals"),
        "total_employer_statutory": apply_rounding(employer_ctc_statutory_sum, "two_decimals"),
        "net_nominal_salary": apply_rounding(gross_val - employee_deductions_sum, "two_decimals"),
    }


def get_default_salary_components_payload():
    """Return default company-level salary component definitions preserving existing formulas."""
    return [
        {
            "code": "basic",
            "name": "Basic Salary",
            "component_type": "earning",
            "calculation_mode": "category_fixed",
            "fixed_amount": 0,
            "percentage": 0,
            "calculation_base": "",
            "formula_expression": "",
            "rounding_mode": "two_decimals",
            "include_in_gross": True,
            "include_in_ctc": False,
            "is_enabled": True,
            "is_custom": False,
            "sort_order": 1,
        },
        {
            "code": "hra",
            "name": "HRA",
            "component_type": "allowance",
            "calculation_mode": "percentage",
            "fixed_amount": 0,
            "percentage": 5.0,
            "calculation_base": "basic",
            "formula_expression": "basic * 0.05",
            "rounding_mode": "two_decimals",
            "include_in_gross": True,
            "include_in_ctc": False,
            "is_enabled": True,
            "is_custom": False,
            "sort_order": 2,
        },
        {
            "code": "da",
            "name": "DA",
            "component_type": "allowance",
            "calculation_mode": "category_fixed",
            "fixed_amount": 0,
            "percentage": 0,
            "calculation_base": "",
            "formula_expression": "",
            "rounding_mode": "two_decimals",
            "include_in_gross": True,
            "include_in_ctc": False,
            "is_enabled": False,
            "is_custom": False,
            "sort_order": 3,
        },
        {
            "code": "cca_site_allowance",
            "name": "CCA / Site Allowance",
            "component_type": "allowance",
            "calculation_mode": "category_fixed",
            "fixed_amount": 0,
            "percentage": 0,
            "calculation_base": "",
            "formula_expression": "",
            "rounding_mode": "two_decimals",
            "include_in_gross": True,
            "include_in_ctc": False,
            "is_enabled": True,
            "is_custom": False,
            "sort_order": 4,
        },
        {
            "code": "attendance_bonus",
            "name": "Attendance Bonus",
            "component_type": "allowance",
            "calculation_mode": "manual",
            "fixed_amount": 0,
            "percentage": 0,
            "calculation_base": "",
            "formula_expression": "",
            "rounding_mode": "two_decimals",
            "include_in_gross": True,
            "include_in_ctc": False,
            "is_enabled": True,
            "is_custom": False,
            "sort_order": 5,
        },
        {
            "code": "bonus",
            "name": "Bonus",
            "component_type": "earning",
            "calculation_mode": "percentage",
            "fixed_amount": 0,
            "percentage": 8.33,
            "calculation_base": "basic",
            "formula_expression": "round(basic * 0.0833)",
            "rounding_mode": "round",
            "include_in_gross": True,
            "include_in_ctc": False,
            "is_enabled": True,
            "is_custom": False,
            "sort_order": 6,
        },
        {
            "code": "leave_encashment",
            "name": "Leave Encashment",
            "component_type": "allowance",
            "calculation_mode": "category_fixed",
            "fixed_amount": 0,
            "percentage": 5.0,
            "calculation_base": "basic",
            "formula_expression": "leave_encashment_ref if leave_encashment_ref > 0 else basic * 0.05",
            "rounding_mode": "two_decimals",
            "include_in_gross": False,
            "include_in_ctc": False,
            "is_enabled": True,
            "is_custom": False,
            "sort_order": 7,
        },
        {
            "code": "transport",
            "name": "Transport Allowance",
            "component_type": "allowance",
            "calculation_mode": "category_fixed",
            "fixed_amount": 1500.0,
            "percentage": 0,
            "calculation_base": "",
            "formula_expression": "",
            "rounding_mode": "two_decimals",
            "include_in_gross": False,
            "include_in_ctc": True,
            "is_enabled": True,
            "is_custom": False,
            "sort_order": 8,
        },
        {
            "code": "uniform_shoes",
            "name": "Uniform & Shoes",
            "component_type": "allowance",
            "calculation_mode": "category_fixed",
            "fixed_amount": 300.0,
            "percentage": 0,
            "calculation_base": "",
            "formula_expression": "",
            "rounding_mode": "two_decimals",
            "include_in_gross": False,
            "include_in_ctc": True,
            "is_enabled": True,
            "is_custom": False,
            "sort_order": 9,
        },
        {
            "code": "gross_salary",
            "name": "Gross Salary",
            "component_type": "summary",
            "calculation_mode": "formula",
            "fixed_amount": 0,
            "percentage": 0,
            "calculation_base": "basic",
            "formula_expression": "basic + hra + da + cca_site_allowance + attendance_bonus + bonus",
            "rounding_mode": "round",
            "include_in_gross": False,
            "include_in_ctc": True,
            "is_enabled": True,
            "is_custom": False,
            "sort_order": 90,
        },
        {
            "code": "ctc",
            "name": "CTC",
            "component_type": "summary",
            "calculation_mode": "formula",
            "fixed_amount": 0,
            "percentage": 0,
            "calculation_base": "gross_salary",
            "formula_expression": "gross_salary + transport + uniform_shoes + employer_pf + employer_esic + employer_lwf",
            "rounding_mode": "two_decimals",
            "include_in_gross": False,
            "include_in_ctc": False,
            "is_enabled": True,
            "is_custom": False,
            "sort_order": 100,
        },
    ]


def get_default_statutory_rules_payload():
    """Return default nominal employee & employer statutory rules."""
    return [
        {
            "code": "employee_pf",
            "name": "Employee PF",
            "contribution_side": "employee",
            "calculation_mode": "percentage",
            "calculation_base": "basic",
            "percentage": 12.0,
            "fixed_amount": 0,
            "wage_ceiling": 15000.0,
            "max_contribution_limit": 1800.0,
            "eligibility_condition": "",
            "formula_expression": "",
            "rounding_mode": "round",
            "include_in_ctc": False,
            "is_enabled": True,
            "is_custom": False,
        },
        {
            "code": "employer_pf",
            "name": "Employer PF",
            "contribution_side": "employer",
            "calculation_mode": "percentage",
            "calculation_base": "basic",
            "percentage": 13.0,
            "fixed_amount": 0,
            "wage_ceiling": 15000.0,
            "max_contribution_limit": 1950.0,
            "eligibility_condition": "",
            "formula_expression": "",
            "rounding_mode": "two_decimals",
            "include_in_ctc": True,
            "is_enabled": True,
            "is_custom": False,
        },
        {
            "code": "employee_esic",
            "name": "Employee ESIC",
            "contribution_side": "employee",
            "calculation_mode": "percentage",
            "calculation_base": "gross_salary - bonus",
            "percentage": 0.75,
            "fixed_amount": 0,
            "wage_ceiling": 21000.0,
            "max_contribution_limit": None,
            "eligibility_condition": "gross_salary <= 21000",
            "formula_expression": "",
            "rounding_mode": "ceil",
            "include_in_ctc": False,
            "is_enabled": True,
            "is_custom": False,
        },
        {
            "code": "employer_esic",
            "name": "Employer ESIC",
            "contribution_side": "employer",
            "calculation_mode": "percentage",
            "calculation_base": "gross_salary - bonus",
            "percentage": 3.25,
            "fixed_amount": 0,
            "wage_ceiling": 21000.0,
            "max_contribution_limit": None,
            "eligibility_condition": "gross_salary <= 21000",
            "formula_expression": "",
            "rounding_mode": "two_decimals",
            "include_in_ctc": True,
            "is_enabled": True,
            "is_custom": False,
        },
        {
            "code": "professional_tax",
            "name": "Professional Tax",
            "contribution_side": "employee",
            "calculation_mode": "conditional",
            "calculation_base": "gross_salary",
            "percentage": 0,
            "fixed_amount": 200.0,
            "wage_ceiling": None,
            "max_contribution_limit": None,
            "eligibility_condition": "gross_salary > 10000",
            "formula_expression": "200",
            "rounding_mode": "round",
            "include_in_ctc": False,
            "is_enabled": False,
            "is_custom": False,
        },
        {
            "code": "employee_lwf",
            "name": "Employee LWF",
            "contribution_side": "employee",
            "calculation_mode": "fixed",
            "calculation_base": "gross_salary",
            "percentage": 0,
            "fixed_amount": 25.0,
            "wage_ceiling": None,
            "max_contribution_limit": None,
            "eligibility_condition": "",
            "formula_expression": "",
            "rounding_mode": "round",
            "include_in_ctc": False,
            "is_enabled": False,
            "is_custom": False,
        },
        {
            "code": "employer_lwf",
            "name": "Employer LWF",
            "contribution_side": "employer",
            "calculation_mode": "fixed",
            "calculation_base": "gross_salary",
            "percentage": 0,
            "fixed_amount": 75.0,
            "wage_ceiling": None,
            "max_contribution_limit": None,
            "eligibility_condition": "",
            "formula_expression": "",
            "rounding_mode": "round",
            "include_in_ctc": True,
            "is_enabled": False,
            "is_custom": False,
        },
    ]


OBSERVED_SALARY_CATEGORIES = [
    {"name": "ITI's (Skilled)", "code": "SKILLED_ITI", "basic_salary": 15239.00, "cca_site_allowance": 0.00, "leave_encashment_ref": 733.00},
    {"name": "12th (Semi-Skilled)", "code": "SEMI_SKILLED_12TH", "basic_salary": 13879.00, "cca_site_allowance": 0.00, "leave_encashment_ref": 668.00},
    {"name": "Un-Skilled", "code": "UNSKILLED", "basic_salary": 12519.00, "cca_site_allowance": 0.00, "leave_encashment_ref": 602.00},
    {"name": "Diploma (Skilled-1)", "code": "DIPLOMA_SKILLED_1", "basic_salary": 15239.00, "cca_site_allowance": 500.00, "leave_encashment_ref": 733.00},
    {"name": "Shift Supervisors", "code": "SHIFT_SUPERVISORS", "basic_salary": 15239.00, "cca_site_allowance": 1000.00, "leave_encashment_ref": 733.00},
    {"name": "Hydra Driver (Skilled)", "code": "HYDRA_DRIVER_SKILLED", "basic_salary": 15239.00, "cca_site_allowance": 2000.00, "leave_encashment_ref": 733.00},
    {"name": "Welder", "code": "WELDER", "basic_salary": 15239.00, "cca_site_allowance": 0.00, "leave_encashment_ref": 733.00},
    {"name": "Executive", "code": "EXECUTIVE", "basic_salary": 15239.00, "cca_site_allowance": 0.00, "leave_encashment_ref": 733.00},
    {"name": "Managerial", "code": "MANAGERIAL", "basic_salary": 15239.00, "cca_site_allowance": 0.00, "leave_encashment_ref": 733.00},
]
