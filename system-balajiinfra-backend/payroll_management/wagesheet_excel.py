from io import BytesIO
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

from .wagesheet_engine import normalize_ws_field_code


THIN_BORDER = Border(
    left=Side(style="thin", color="CBD5E1"),
    right=Side(style="thin", color="CBD5E1"),
    top=Side(style="thin", color="CBD5E1"),
    bottom=Side(style="thin", color="CBD5E1"),
)


def _hex_argb(color_str: str, default: str = "4F46E5") -> str:
    s = str(color_str or "").strip().lstrip("#")
    if len(s) == 6:
        return "FF" + s.upper()
    return "FF" + default


def _build_ws_base(company, columns: list[dict], meta: dict | None = None):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Wage Sheet"

    active_cols = [c for c in (columns or []) if c.get("status", "active") != "inactive"]
    num_cols = max(1, len(active_cols))

    # Row 1: Company Name
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=num_cols)
    c1 = ws.cell(row=1, column=1, value=f"{company.name} — Wage Sheet")
    c1.font = Font(name="Calibri", size=14, bold=True, color="FF0F172A")
    c1.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 26

    # Row 2: Billing Period & Company Info
    m = meta or {}
    period_str = f"Payroll Month: {m['payroll_month']}" if m.get("payroll_month") else "Wage Sheet Template"
    if m.get("period_start") and m.get("period_end"):
        period_str = f"Billing Period: {m['period_start']} to {m['period_end']}"
    info_parts = [p for p in [company.vendor, company.gst, period_str] if p]
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=num_cols)
    c2 = ws.cell(row=2, column=1, value=" | ".join(info_parts))
    c2.font = Font(name="Calibri", size=10, italic=True, color="FF475569")
    c2.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[2].height = 20

    # Row 3: Grouped & Merged Section Headers
    ws.row_dimensions[3].height = 22
    ws.row_dimensions[4].height = 28

    col_idx = 1
    while col_idx <= len(active_cols):
        col = active_cols[col_idx - 1]
        grp = (col.get("group") or "GENERAL").strip()
        span_end = col_idx
        while span_end < len(active_cols) and (active_cols[span_end].get("group") or "GENERAL").strip() == grp:
            span_end += 1

        if span_end > col_idx:
            ws.merge_cells(start_row=3, start_column=col_idx, end_row=3, end_column=span_end)

        grp_cell = ws.cell(row=3, column=col_idx, value=grp.upper())
        bg = _hex_argb(col.get("color"), "475569")
        grp_cell.fill = PatternFill(start_color=bg, end_color=bg, fill_type="solid")
        grp_cell.font = Font(name="Calibri", size=10, bold=True, color="FFFFFFFF")
        grp_cell.alignment = Alignment(horizontal="center", vertical="center")
        for c_i in range(col_idx, span_end + 1):
            ws.cell(row=3, column=c_i).border = THIN_BORDER
            ws.cell(row=3, column=c_i).fill = PatternFill(start_color=bg, end_color=bg, fill_type="solid")
        col_idx = span_end + 1

    # Row 4: Column Headers
    for idx, col in enumerate(active_cols, start=1):
        cell = ws.cell(row=4, column=idx, value=col.get("label") or normalize_ws_field_code(col, idx - 1))
        bg = _hex_argb(col.get("color"), "4F46E5")
        align = col.get("text_align") or "center"

        cell.fill = PatternFill(start_color=bg, end_color=bg, fill_type="solid")
        cell.font = Font(name="Calibri", size=10, bold=True, color="FFFFFFFF")
        cell.alignment = Alignment(horizontal=align, vertical="center", wrap_text=True)
        cell.border = THIN_BORDER

        col_letter = get_column_letter(idx)
        px_width = int(col.get("width") or 115)
        ws.column_dimensions[col_letter].width = max(10, round(px_width / 7.5, 1))
        if col.get("visible") is False:
            ws.column_dimensions[col_letter].hidden = True

    ws.freeze_panes = "A5"
    return wb, ws, active_cols


def build_wagesheet_template_xlsx(company, columns: list[dict]) -> BytesIO:
    wb, ws, active_cols = _build_ws_base(company, columns)
    for row_num in range(5, 15):
        ws.row_dimensions[row_num].height = 20
        for col_idx, col in enumerate(active_cols, start=1):
            cell = ws.cell(row=row_num, column=col_idx)
            ctype = col.get("column_type", "manual_input")
            cell.value = (row_num - 4) if ctype == "auto_number" else (col.get("default_value") or "")
            cell.border = THIN_BORDER
            cell.alignment = Alignment(horizontal=col.get("text_align") or "left", vertical="center")
    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


def build_wagesheet_populated_xlsx(company, columns: list[dict], rows: list[dict], meta: dict | None = None) -> BytesIO:
    wb, ws, active_cols = _build_ws_base(company, columns, meta)
    totals = {}

    for row_offset, rec in enumerate(rows, start=5):
        ws.row_dimensions[row_offset].height = 20
        vals = rec.get("values") or rec
        for col_idx, col in enumerate(active_cols, start=1):
            code = normalize_ws_field_code(col, col_idx - 1)
            ctype = col.get("column_type", "manual_input")
            dtype = col.get("data_type", "decimal")
            precision = int(col.get("decimal_precision") if col.get("decimal_precision") is not None else 2)

            v = (row_offset - 4) if ctype == "auto_number" else vals.get(code, "")
            cell = ws.cell(row=row_offset, column=col_idx, value=v)
            cell.border = THIN_BORDER
            cell.alignment = Alignment(
                horizontal=col.get("text_align") or ("right" if dtype in ("integer", "decimal", "currency") else "left"),
                vertical="center",
            )
            if dtype in ("integer", "decimal", "currency") and isinstance(v, (int, float)):
                if dtype == "currency":
                    cell.number_format = "#,##0.00"
                elif precision == 0:
                    cell.number_format = "0"
                else:
                    cell.number_format = "0." + ("0" * precision)
                totals[code] = totals.get(code, 0.0) + float(v)

    total_row = 5 + len(rows)
    ws.row_dimensions[total_row].height = 22
    total_fill = PatternFill(start_color="FFF1F5F9", end_color="FFF1F5F9", fill_type="solid")
    for col_idx, col in enumerate(active_cols, start=1):
        code = normalize_ws_field_code(col, col_idx - 1)
        dtype = col.get("data_type", "decimal")
        cell = ws.cell(row=total_row, column=col_idx)
        cell.fill = total_fill
        cell.border = THIN_BORDER
        cell.font = Font(name="Calibri", size=10, bold=True, color="FF0F172A")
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
