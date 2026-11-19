# -*- coding: utf-8 -*-
"""Build the Ngoma business plan workbook (36 sheets) using the xlsx skill design system."""
import sys, os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from openpyxl import Workbook
import render  # applies warm palette on import

import sheets_core, sheets_tm, sheets_rea, sheets_af, sheets_ng, sheets_biz, sheets_fin, sheets_exe

ALL = (
    sheets_core.SHEETS
    + sheets_tm.SHEETS
    + sheets_rea.SHEETS
    + sheets_af.SHEETS
    + sheets_ng.SHEETS
    + sheets_biz.SHEETS
    + sheets_fin.SHEETS
    + sheets_exe.SHEETS
)

OUT = "/home/z/my-project/public/ngoma-business-plan.xlsx"

def main():
    assert len(ALL) == 36, f"Expected 36 sheets, got {len(ALL)}"
    names = [s["name"] for s in ALL]
    assert len(set(names)) == 36, "Duplicate sheet names"
    for n in names:
        assert len(n) <= 31, f"Sheet name too long: {n} ({len(n)})"

    wb = Workbook()
    for i, spec in enumerate(ALL):
        render.render_sheet(wb, spec, first=(i == 0))

    wb.properties.creator = "Z.ai"
    wb.properties.title = "Ngoma — Pan-African Live Events Operating System · Business Plan v1.0"
    wb.properties.subject = "Ticketmaster teardown, REA program, African market, architecture, financials"
    wb.active = 0
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    wb.save(OUT)
    print(f"Saved {OUT}")
    print(f"Sheets ({len(ALL)}):")
    for i, n in enumerate(names, 1):
        print(f"  {i:2d}. {n}")

if __name__ == "__main__":
    main()
