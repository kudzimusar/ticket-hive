"""
TicketHive business plan workbook — block renderer on top of the xlsx skill design system.
All colors/fonts/styles come from templates/base.py (single source of truth).
"""
import sys, os, math, unicodedata

XLSX_SKILL_DIR = "/home/z/my-project/skills/xlsx"
for _p in [XLSX_SKILL_DIR, os.path.join(XLSX_SKILL_DIR, "templates")]:
    if _p not in sys.path:
        sys.path.insert(0, _p)

import base as B  # xlsx skill design tokens & factories
from openpyxl.styles import Alignment, Font, PatternFill

B.use_palette_explicit("warm")  # warm terracotta — matches the TicketHive brand system


def _dw(text):
    """Display width estimate (CJK ~1.7, latin 1)."""
    if text is None:
        return 0
    s = str(text)
    w = 0.0
    for ch in s:
        w += 1.7 if unicodedata.east_asian_width(ch) in ("W", "F") else 1.0
    return w


def _lines_needed(text, col_width):
    """Estimate wrapped line count for a cell in a column of given width."""
    if text is None:
        return 1
    s = str(text)
    if not s:
        return 1
    eff = max(4.0, col_width - 1.6)
    lines, cur = 1, 0.0
    for word in s.split(" "):
        ww = _dw(word) + 1.0
        if cur + ww > eff and cur > 0:
            lines += 1
            cur = ww
        else:
            cur += ww
        while _dw(word) > eff:  # very long token
            lines += 1
            word = word[int(eff):]
            ww = _dw(word) + 1.0
            cur = ww
    return lines


def _row_height(cells, widths, wrap_cols, base_h=22.0):
    h = base_h
    for i, c in enumerate(cells):
        if i >= len(widths):
            break
        if wrap_cols and i in wrap_cols:
            n = _lines_needed(c, widths[i])
            h = max(h, min(150.0, n * 14.5 + 7.0))
    return h


ALIGN = {
    "l": Alignment(horizontal="left", vertical="top", wrap_text=True),
    "c": Alignment(horizontal="center", vertical="center", wrap_text=True),
    "r": Alignment(horizontal="right", vertical="center"),
    "lt": Alignment(horizontal="left", vertical="top", wrap_text=True),
}
NUMFMT = {
    "money": "$#,##0",
    "money2": "$#,##0.00",
    "int": "#,##0",
    "pct": "0.0%",
    "dec1": "#,##0.0",
}


def render_sheet(wb, spec, first=False):
    name = spec["name"]
    ws = wb.active if first else wb.create_sheet(name)
    ws.title = name
    tab = spec.get("tab")
    if tab:
        ws.sheet_properties.tabColor = tab
    widths = spec["col_widths"]
    last_col = len(widths) + 1  # data starts at column B

    B.setup_sheet(ws, title=spec.get("title", name), last_col=last_col)

    # Subtitle (row 3)
    if spec.get("subtitle"):
        ws.merge_cells(start_row=3, start_column=2, end_row=3, end_column=last_col)
        c = ws.cell(row=3, column=2, value=spec["subtitle"])
        c.font = B.font_caption()
        c.alignment = Alignment(horizontal="left", vertical="center", wrap_text=False)
        ws.row_dimensions[3].height = 16

    for i, w in enumerate(widths):
        ws.column_dimensions[chr(ord("B") + i) if i < 25 else "Z"].width = w

    row = 4
    for block in spec["blocks"]:
        row = _render_block(ws, block, row, last_col, widths)

    ws.freeze_panes = "B4"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    return ws


def _gap(row, n=1):
    return row + n


def _render_block(ws, block, row, last_col, widths):
    t = block["type"]

    if t == "section":
        row += 1  # breathing room before a section band
        ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=last_col)
        for col in range(2, last_col + 1):
            cell = ws.cell(row=row, column=col)
            cell.fill = B.fill_total()
        c = ws.cell(row=row, column=2, value=block["text"])
        c.font = Font(name=B.FONT_NAME, size=12, bold=B.HEADER_BOLD, color=B.PRIMARY)
        c.alignment = Alignment(horizontal="left", vertical="center")
        ws.row_dimensions[row].height = 24
        return row + 1

    if t == "table":
        header = block.get("header")
        rows = block.get("rows", [])
        aligns = block.get("aligns") or ["l"] * len(widths)
        formats = block.get("formats") or [None] * len(widths)
        ncols = len(header) if header else len(block.get("cols", widths))
        if header:
            for j, h in enumerate(header):
                ws.cell(row=row, column=2 + j, value=h)
            B.style_header_row(ws, row_num=row, col_start=2, col_end=2 + ncols - 1)
            row += 1
        row_formats = block.get("row_formats")
        zebra = 0
        for r_i, r in enumerate(rows):
            rf = row_formats[r_i] if row_formats and r_i < len(row_formats) else None
            for j, v in enumerate(r):
                cell = ws.cell(row=row, column=2 + j)
                cell.value = v
                is_num = isinstance(v, (int, float)) and not isinstance(v, bool)
                is_formula = isinstance(v, str) and v.startswith("=")
                fmt = formats[j] if j < len(formats) else None
                if not fmt and rf and 0 < j < len(r) - 1:
                    fmt = rf
                if fmt and (is_num or is_formula):
                    cell.number_format = NUMFMT[fmt]
            B.style_data_row(ws, row_num=row, col_start=2, col_end=2 + ncols - 1, row_index=zebra)
            for j in range(ncols):
                cell = ws.cell(row=row, column=2 + j)
                if isinstance(cell.value, (int, float)) and not isinstance(cell.value, bool):
                    cell.alignment = ALIGN["r"]
                else:
                    a = aligns[j] if j < len(aligns) else "l"
                    cell.alignment = ALIGN.get(a, ALIGN["l"])
            wrap_cols = set(range(ncols))
            ws.row_dimensions[row].height = _row_height(r, widths, wrap_cols)
            row += 1
            zebra += 1
        if block.get("total"):
            tr = block["total"]
            for j, v in enumerate(tr):
                cell = ws.cell(row=row, column=2 + j, value=v)
                if formats[j] and isinstance(v, (int, float)) and not isinstance(v, bool):
                    cell.number_format = NUMFMT[formats[j]]
            B.style_total_row(ws, row_num=row, col_start=2, col_end=2 + ncols - 1)
            for j in range(ncols):
                cell = ws.cell(row=row, column=2 + j)
                cell.alignment = (
                    ALIGN["r"] if isinstance(cell.value, (int, float)) and not isinstance(cell.value, bool)
                    else Alignment(horizontal="left", vertical="center")
                )
            row += 1
        return _gap(row)

    if t == "bullets":
        zebra = 0
        for item in block["items"]:
            ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=last_col)
            for col in range(2, last_col + 1):
                ws.cell(row=row, column=col).fill = B.fill_data_row(zebra)
            c = ws.cell(row=row, column=2, value="•  " + str(item))
            c.font = B.font_body()
            c.alignment = ALIGN["l"]
            total_w = sum(widths)
            ws.row_dimensions[row].height = _row_height([item], [total_w], {0})
            row += 1
            zebra += 1
        return _gap(row)

    if t == "note":
        ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=last_col)
        c = ws.cell(row=row, column=2, value=block.get("text", ""))
        c.font = B.font_caption()
        c.alignment = ALIGN["l"]
        total_w = sum(widths)
        ws.row_dimensions[row].height = _row_height([block.get("text", "")], [total_w], {0}, base_h=14.0)
        return row + 1

    if t == "kv":
        # Simple two-column key/value listing (key styled as subheader text)
        for k, v in block["rows"]:
            kc = ws.cell(row=row, column=2, value=k)
            kc.font = B.font_subheader()
            kc.alignment = Alignment(horizontal="left", vertical="top", wrap_text=True)
            ws.merge_cells(start_row=row, start_column=3, end_row=row, end_column=last_col)
            vc = ws.cell(row=row, column=3, value=v)
            vc.font = B.font_body()
            vc.alignment = ALIGN["l"]
            h = max(_row_height([v], [sum(widths[1:])], {0}), _row_height([k], [widths[0]], {0}))
            ws.row_dimensions[row].height = h
            row += 1
        return _gap(row)

    raise ValueError("Unknown block type: %s" % t)
