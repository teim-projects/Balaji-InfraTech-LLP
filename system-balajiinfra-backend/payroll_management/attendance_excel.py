from io import BytesIO
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

from .attendance_engine import evaluate_attendance_row, normalize_field_code


THIN_BORDER = Border(
    left=Side(style="thin", color="CBD5E1"),
    right=Side(style="thin", color="CBD5E1"),
    top=Side(style="thin", color="CBD5E1"),
    bottom=Side(style="thin", color="CBD5E1"),
)


def _hex_argb(color_str: str, default: str = "2563EB") -> str:
    s = str(color_str or "").strip().lstrip("#")
    if len(s) == 6:
        return "FF" + s.upper()
    return "FF" + default


def _build_workbook_base(company_name: str, columns: list[dict], batch_meta: dict | None = None):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Attendance & Deduction"

    active_cols = [c for c in (columns or []) if c.get("status", "active") != "inactive"]
    num_cols = max(1, len(active_cols))

    # Row 1: Company Title
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=num_cols)
    c1 = ws.cell(row=1, column=1, value=f"{company_name} — Attendance & Deduction Sheet")
    c1.font = Font(name="Calibri", size=14, bold=True, color="FF0F172A")
    c1.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 26

    # Row 2: Billing Period & Metadata
    meta = batch_meta or {}
    period_str = ""
    if meta.get("period_start") and meta.get("period_end"):
        period_str = f"Billing Period: {meta['period_start']} to {meta['period_end']}"
    elif meta.get("payroll_month"):
        period_str = f"Payroll Month: {meta['payroll_month']}"
    status_str = f" | Status: {str(meta.get('status', 'draft')).upper()} | Template v{meta.get('template_version', 1)}"
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=num_cols)
    c2 = ws.cell(row=2, column=1, value=f"{period_str}{status_str}".strip(" |"))
    c2.font = Font(name="Calibri", size=10, italic=True, color="FF475569")
    c2.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[2].height = 20

    # Row 3: Grouped & Merged Section Headers
    ws.row_dimensions[3].height = 22
    ws.row_dimensions[4].height = 26

    col_idx = 1
    while col_idx <= len(active_cols):
        col = active_cols[col_idx - 1]
        grp = (col.get("group") or "").strip()
        if not grp:
            # Ungrouped column: make Heading Name the main header spanning rows 3 and 4 with Header Background
            ws.merge_cells(start_row=3, start_column=col_idx, end_row=4, end_column=col_idx)
            label_val = col.get("label") or normalize_field_code(col, col_idx - 1)
            bg = _hex_argb(col.get("color"), "475569")
            fg = _hex_argb(col.get("font_color"), "FFFFFF")
            fsize = int(col.get("font_size") or 11)
            align = col.get("text_align") or "center"

            top_cell = ws.cell(row=3, column=col_idx, value=label_val)
            top_cell.fill = PatternFill(start_color=bg, end_color=bg, fill_type="solid")
            top_cell.font = Font(name="Calibri", size=fsize, bold=True, color=fg)
            top_cell.alignment = Alignment(horizontal=align, vertical="center", wrap_text=True)
            top_cell.border = THIN_BORDER
            ws.cell(row=4, column=col_idx).border = THIN_BORDER
            ws.cell(row=4, column=col_idx).fill = PatternFill(start_color=bg, end_color=bg, fill_type="solid")
            col_idx += 1
            continue

        span_end = col_idx
        while span_end < len(active_cols) and (active_cols[span_end].get("group") or "").strip() == grp:
            span_end += 1

        if span_end > col_idx:
            ws.merge_cells(start_row=3, start_column=col_idx, end_row=3, end_column=span_end)

        grp_cell = ws.cell(row=3, column=col_idx, value=grp.upper())
        bg = _hex_argb(col.get("color"), "475569")
        fg = _hex_argb(col.get("font_color"), "FFFFFF")
        grp_cell.fill = PatternFill(start_color=bg, end_color=bg, fill_type="solid")
        grp_cell.font = Font(name="Calibri", size=10, bold=True, color=fg)
        grp_cell.alignment = Alignment(horizontal="center", vertical="center")
        for c_i in range(col_idx, span_end + 1):
            ws.cell(row=3, column=c_i).border = THIN_BORDER
            ws.cell(row=3, column=c_i).fill = PatternFill(start_color=bg, end_color=bg, fill_type="solid")
        col_idx = span_end + 1

    # Row 4: Column Headers (for grouped columns) & Column Widths/Visibility (for all)
    for idx, col in enumerate(active_cols, start=1):
        grp = (col.get("group") or "").strip()
        if grp:
            cell = ws.cell(row=4, column=idx, value=col.get("label") or normalize_field_code(col, idx - 1))
            bg = _hex_argb(col.get("color"), "2563EB")
            fg = _hex_argb(col.get("font_color"), "FFFFFF")
            fsize = int(col.get("font_size") or 11)
            align = col.get("text_align") or "center"

            cell.fill = PatternFill(start_color=bg, end_color=bg, fill_type="solid")
            cell.font = Font(name="Calibri", size=fsize, bold=True, color=fg)
            cell.alignment = Alignment(horizontal=align, vertical="center", wrap_text=True)
            cell.border = THIN_BORDER

        col_letter = get_column_letter(idx)
        px_width = int(col.get("width") or 120)
        ws.column_dimensions[col_letter].width = max(10, round(px_width / 7.5, 1))
        if col.get("visible") is False:
            ws.column_dimensions[col_letter].hidden = True

    ws.freeze_panes = "A5"
    return wb, ws, active_cols


def build_attendance_template_xlsx(company, columns: list[dict], batch_meta: dict | None = None) -> BytesIO:
    wb, ws, active_cols = _build_workbook_base(company.name, columns, batch_meta)
    for row_num in range(5, 15):
        ws.row_dimensions[row_num].height = 20
        for col_idx, col in enumerate(active_cols, start=1):
            cell = ws.cell(row=row_num, column=col_idx)
            ctype = col.get("column_type", "manual_input")
            if ctype == "auto_number":
                cell.value = row_num - 4
            elif ctype == "payroll_result":
                cell.value = "Pending Payroll"
            else:
                cell.value = col.get("default_value") if col.get("default_value") not in (None, "") else ""
            cell.border = THIN_BORDER
            cell.alignment = Alignment(horizontal=col.get("text_align") or "left", vertical="center")
    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


def build_attendance_sheet_xlsx(company, columns: list[dict], records: list[dict], batch_meta: dict | None = None) -> BytesIO:
    wb, ws, active_cols = _build_workbook_base(company.name, columns, batch_meta)
    totals = {}

    for row_offset, rec in enumerate(records, start=5):
        ws.row_dimensions[row_offset].height = 20
        vals = rec.get("values") or rec
        for col_idx, col in enumerate(active_cols, start=1):
            code = normalize_field_code(col, col_idx - 1)
            ctype = col.get("column_type", "manual_input")
            dtype = col.get("data_type", "decimal")
            precision = int(col.get("decimal_precision") if col.get("decimal_precision") is not None else 2)

            if ctype == "auto_number":
                v = row_offset - 4
            elif ctype == "payroll_result":
                v = "Pending Payroll"
            else:
                v = vals.get(code, "")

            cell = ws.cell(row=row_offset, column=col_idx, value=v)
            cell.border = THIN_BORDER
            cell.alignment = Alignment(horizontal=col.get("text_align") or ("right" if dtype in ("integer", "decimal", "currency") else "left"), vertical="center")

            if dtype in ("integer", "decimal", "currency") and isinstance(v, (int, float)):
                if dtype == "currency":
                    cell.number_format = "#,##0.00"
                elif precision == 0:
                    cell.number_format = "0"
                else:
                    cell.number_format = "0." + ("0" * precision)
                totals[code] = totals.get(code, 0.0) + float(v)

    # Total Row
    total_row = 5 + len(records)
    ws.row_dimensions[total_row].height = 22
    total_fill = PatternFill(start_color="FFF1F5F9", end_color="FFF1F5F9", fill_type="solid")
    for col_idx, col in enumerate(active_cols, start=1):
        code = normalize_field_code(col, col_idx - 1)
        dtype = col.get("data_type", "decimal")
        cell = ws.cell(row=total_row, column=col_idx)
        cell.fill = total_fill
        cell.border = THIN_BORDER
        cell.font = Font(name="Calibri", size=11, bold=True, color="FF0F172A")
        if col_idx == 1:
            cell.value = "TOTAL"
        elif code in totals and col.get("column_type") != "auto_number":
            cell.value = round(totals[code], 2)
            cell.number_format = "#,##0.00" if dtype == "currency" else "0.00"
            cell.alignment = Alignment(horizontal="right", vertical="center")

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


def _norm_header(val: str) -> str:
    return "".join(ch for ch in str(val or "").lower() if ch.isalnum())


def parse_attendance_excel_import(
    file_obj,
    company,
    columns: list[dict],
    employees_qs,
    existing_emp_ids: set[int] | None = None,
    company_policy: dict | None = None,
) -> dict:
    """
    Parse uploaded .xlsx file (single-sheet template or multi-sheet Anantapur workbook)
    and return an interactive preview with matched, unmatched, duplicates, and validation errors.
    """
    wb = openpyxl.load_workbook(file_obj, data_only=True, read_only=True)
    existing_emp_ids = existing_emp_ids or set()

    # Build employee lookup maps strictly within this company
    emp_by_code = {}
    emp_by_hrms = {}
    for emp in employees_qs:
        if emp.balaji_emp_code:
            emp_by_code[str(emp.balaji_emp_code).strip().upper()] = emp
        if emp.hrms_id:
            emp_by_hrms[str(emp.hrms_id).strip().upper()] = emp

    # Build header -> field_code mapping from company's template
    header_to_code = {}
    for idx, col in enumerate(columns or []):
        code = normalize_field_code(col, idx)
        header_to_code[_norm_header(code)] = code
        if col.get("label"):
            header_to_code[_norm_header(col["label"])] = code

    # Aliases for common & Anantapur workbook headers (inputs only; NEVER salary outputs!)
    sheet_aliases = {
        "balajiempcode": "employee_code",
        "empcode": "employee_code",
        "employeecode": "employee_code",
        "gateno": "hrms_id",
        "hrmsid": "hrms_id",
        "paiddays": "paid_days",
        "manday": "paid_days",
        "mandays": "paid_days",
        "actualdays": "actual_days",
        "paidothours": "ot_hours",
        "othours": "ot_hours",
        "ot": "ot_hours",
        "other": "other_deduction",
        "otherded": "other_deduction",
        "shoestshirt": "shoes_deduction",
        "showstshirt": "shoes_deduction",
        "rashan": "rashan",
        "roomrent": "room_rent",
        "lightbill": "light_bill",
        "lpg": "lpg",
        "advance": "advance",
        "canteen": "canteen",
    }
    for k, v in sheet_aliases.items():
        if k not in header_to_code:
            header_to_code[k] = v

    # Multi-sheet merge keyed by normalized identifier
    merged_by_ident: dict[str, dict] = {}
    sheet_names = [s.upper() for s in wb.sheetnames]
    is_anantapur_multi = any("DUTY PAYROLL" in s for s in sheet_names) or any("OT PAYROLL" in s for s in sheet_names)

    for ws in wb.worksheets:
        ws_upper = ws.title.upper()
        # Determine allowed fields for multi-sheet Anantapur mode so calculated salary columns are never imported
        allowed_fields = None
        if is_anantapur_multi:
            if "DUTY" in ws_upper:
                allowed_fields = {"employee_code", "hrms_id", "paid_days", "actual_days"}
            elif "OT" in ws_upper:
                allowed_fields = {"employee_code", "hrms_id", "ot_hours"}
            elif "ADV" in ws_upper or "DED" in ws_upper:
                allowed_fields = {"employee_code", "hrms_id", "other_deduction", "shoes_deduction", "rashan", "room_rent", "light_bill", "lpg", "advance", "canteen"}
            else:
                continue

        rows_iter = ws.iter_rows(values_only=True)
        header_map = None
        for r_idx, row in enumerate(rows_iter, start=1):
            if not row or all(cell is None or str(cell).strip() == "" for cell in row):
                continue
            row_norms = [_norm_header(c) for c in row]
            if header_map is None:
                if any(h in ("balajiempcode", "empcode", "employeecode", "gateno", "hrmsid") for h in row_norms):
                    header_map = {}
                    for c_i, h in enumerate(row_norms):
                        if h in header_to_code:
                            f_code = header_to_code[h]
                            if allowed_fields is None or f_code in allowed_fields:
                                header_map[c_i] = f_code
                continue

            # Skip total/summary rows
            first_str = str(row[0] or "").strip().upper()
            if first_str in ("TOTAL", "GRAND TOTAL", "SR NO", "SR.NO"):
                continue

            row_data = {}
            for c_i, f_code in header_map.items():
                if c_i < len(row) and row[c_i] is not None:
                    row_data[f_code] = row[c_i]

            ident = str(row_data.get("employee_code") or row_data.get("hrms_id") or "").strip().upper()
            if not ident:
                continue

            if ident not in merged_by_ident:
                merged_by_ident[ident] = {"_ident": ident, "_row_num": r_idx}
            merged_by_ident[ident].update(row_data)

    matched_rows = []
    unmatched_employees = []
    duplicate_records = []
    validation_errors = []
    seen_emp_ids = set()

    for ident, raw_vals in merged_by_ident.items():
        emp = emp_by_code.get(ident) or emp_by_hrms.get(ident)
        if not emp:
            unmatched_employees.append({
                "identifier": ident,
                "row_num": raw_vals.get("_row_num"),
                "reason": "No matching employee found in this company.",
            })
            continue

        if emp.id in seen_emp_ids or emp.id in existing_emp_ids:
            duplicate_records.append({
                "identifier": ident,
                "employee_id": emp.id,
                "employee_name": emp.name,
                "reason": "Duplicate employee entry for this billing period.",
            })
            continue
        seen_emp_ids.add(emp.id)

        emp_dict = {
            "id": emp.id,
            "balaji_emp_code": emp.balaji_emp_code or "",
            "hrms_id": emp.hrms_id or "",
            "name": emp.name or "",
            "department": emp.department or "",
            "designation": emp.designation or "",
            "category": emp.category or "",
            "calculation_days": emp.calculation_days or 27,
        }
        evaluated, row_errs = evaluate_attendance_row(
            columns=columns,
            row_values=raw_vals,
            employee_data=emp_dict,
            company_policy=company_policy,
        )
        if row_errs:
            validation_errors.append({
                "identifier": ident,
                "employee_name": emp.name,
                "errors": row_errs,
            })

        matched_rows.append({
            "employee_id": emp.id,
            "employee_code": emp.balaji_emp_code or "",
            "hrms_id": emp.hrms_id or "",
            "employee_name": emp.name or "",
            "values": evaluated,
            "errors": row_errs,
        })

    return {
        "matched_rows": matched_rows,
        "unmatched_employees": unmatched_employees,
        "duplicate_records": duplicate_records,
        "validation_errors": validation_errors,
        "summary": {
            "total_rows": len(merged_by_ident),
            "valid_count": sum(1 for r in matched_rows if not r["errors"]),
            "invalid_count": len(validation_errors),
            "unmatched_count": len(unmatched_employees),
            "duplicate_count": len(duplicate_records),
        },
    }
