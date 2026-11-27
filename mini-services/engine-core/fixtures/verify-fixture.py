#!/usr/bin/env python3
"""
verify-fixture.py — Task 1-b parse-back verification.

Opens catalog-fixture-r2.xlsx with openpyxl, prints per-tab row counts, and
asserts that every mandated edge case exists. Also cross-checks the flattened
CSV (row counts per tab + neutralized formula-injection cell).

Exit code 0 = all assertions passed.
"""

from __future__ import annotations

import csv
import os
import sys

from openpyxl import load_workbook

HERE = os.path.dirname(os.path.abspath(__file__))
XLSX_PATH = os.path.join(HERE, "catalog-fixture-r2.xlsx")
CSV_PATH = os.path.join(HERE, "catalog-fixture-r2.csv")

EXPECTED_TABS = [
    "Read me", "Master events", "Organizations", "Editions", "Pricing",
    "Venues", "Contacts", "Outreach", "Demo catalogue", "Engine staging",
    "OCR intake", "Sources", "Research queue", "Repo mapping", "Dictionary",
]

EXPECTED_COUNTS = {
    "Read me": 9, "Master events": 20, "Organizations": 14, "Editions": 18,
    "Pricing": 12, "Venues": 12, "Contacts": 6, "Outreach": 14,
    "Demo catalogue": 10, "Engine staging": 10, "OCR intake": 10,
    "Sources": 12, "Research queue": 8, "Repo mapping": 15, "Dictionary": 20,
}

DIRECTIVE_EVTS = [
    "EVT-0001", "EVT-0002", "EVT-0003", "EVT-0004", "EVT-0010", "EVT-0011",
    "EVT-0014", "EVT-0030", "EVT-0103", "EVT-0104", "EVT-0110", "EVT-0138",
    "EVT-0141", "EVT-0142", "EVT-0154", "EVT-0165",
]

INJECTION_FORMULA = '=HYPERLINK("http://evil.example","click")'
NEUTRALIZED_FORMULA = "'" + INJECTION_FORMULA

failures: list[str] = []


def check(label: str, condition: bool) -> None:
    status = "PASS" if condition else "FAIL"
    print(f"  [{status}] {label}")
    if not condition:
        failures.append(label)


def rows_as_dicts(ws):
    header = [c.value for c in ws[1]]
    out = []
    for row in ws.iter_rows(min_row=2, values_only=True):
        if all(v is None for v in row):
            continue
        out.append(dict(zip(header, row)))
    return out


def main() -> int:
    wb = load_workbook(XLSX_PATH, data_only=False)
    print("catalog-fixture-r2.xlsx parse-back verification")
    print()
    print(f"{'Tab':<18} {'Rows':>6}")
    print("-" * 26)

    data: dict[str, list] = {}
    for tab in EXPECTED_TABS:
        if tab not in wb.sheetnames:
            print(f"{'MISSING TAB':<18} {tab}")
            failures.append(f"missing tab {tab}")
            continue
        rows = rows_as_dicts(wb[tab])
        data[tab] = rows
        print(f"{tab:<18} {len(rows):>6}")
    print("-" * 26)
    print(f"{'TOTAL':<18} {sum(len(r) for r in data.values()):>6}")
    print()

    print("Tab inventory & counts:")
    check("15 tabs present in workbook order", wb.sheetnames == EXPECTED_TABS)
    for tab, expected in EXPECTED_COUNTS.items():
        check(f"{tab}: {expected} rows", len(data.get(tab, [])) == expected)
    print()

    master = {r["external_id"]: r for r in data.get("Master events", [])}
    print("Directive-named master events:")
    check("all 16 directive EVT ids present",
          all(eid in master for eid in DIRECTIVE_EVTS))
    check("internal validation rows EVT-9001..EVT-9004 present",
          all(f"EVT-900{i}" in master for i in (1, 2, 3, 4)))
    print()

    print("Edge cases:")
    # 1. exact duplicate rows (same external_id repeated, identical content)
    ocr = data.get("OCR intake", [])
    ocr_rows = [tuple(r.values()) for r in ocr]
    dup_ids = [r["external_id"] for r in ocr if r["external_id"] == "OCR-0009"]
    check("exact duplicate pair: OCR-0009 appears twice",
          len(dup_ids) == 2)
    check("duplicate rows are byte-identical",
          len(set(ocr_rows)) == len(ocr_rows) - 1)
    # 2. event with missing date
    check("EVT-9001 missing date (blank date_local, date_status=MISSING)",
          master.get("EVT-9001", {}).get("date_local") in (None, "")
          and master.get("EVT-9001", {}).get("date_status") == "MISSING")
    # 3. invalid currency
    pricing = data.get("Pricing", [])
    check("invalid currency 'ZWL99' in PRC-0011",
          any(r["external_id"] == "PRC-0011" and r["currency"] == "ZWL99"
              for r in pricing))
    # 4. formula-injection cell in a notes field
    evt9003 = master.get("EVT-9003", {})
    ws_master = wb["Master events"]
    header = [c.value for c in ws_master[1]]
    notes_idx = header.index("notes") + 1
    id_idx = header.index("external_id") + 1
    injection_cell = None
    for row in ws_master.iter_rows(min_row=2):
        if row[id_idx - 1].value == "EVT-9003":
            injection_cell = row[notes_idx - 1]
    check("EVT-9003 notes holds the injection formula string",
          evt9003.get("notes") == INJECTION_FORMULA)
    check("EVT-9003 notes cell is a stored formula (data_type 'f')",
          injection_cell is not None and injection_cell.data_type == "f")
    # 5. unsupported market country
    check("EVT-9002 references unsupported market country BR",
          master.get("EVT-9002", {}).get("country") == "BR")
    # 6. historical past-dated edition
    editions = data.get("Editions", [])
    check("EDT-0001 is a historical past-dated edition (2024-09-27)",
          any(r["external_id"] == "EDT-0001"
              and r["date_local"] == "2024-09-27"
              and r["status"] == "HISTORICAL" for r in editions))
    # 7. undated future series
    check("EVT-9004 is an undated future series",
          master.get("EVT-9004", {}).get("date_status") == "UNDATED_FUTURE"
          and master.get("EVT-9004", {}).get("date_local") in (None, ""))
    # bonus: year-only ambiguous date
    check("PRC-0012 observed_at is year-only '2025'",
          any(r["external_id"] == "PRC-0012" and r["observed_at"] == "2025"
              for r in pricing))
    # bonus: alias variants
    orgs = {r["external_id"]: r for r in data.get("Organizations", [])}
    check("org alias variants ORG-0004/ORG-0008 reference canonicals",
          orgs.get("ORG-0004", {}).get("alias_of") == "ORG-0003"
          and orgs.get("ORG-0008", {}).get("alias_of") == "ORG-0007")
    print()

    print("Demo catalogue status mix:")
    demo_statuses = sorted(r["demo_status"] for r in data.get(
        "Demo catalogue", []))
    check("demo statuses: 5 READY + 1 each of the other five",
          demo_statuses == sorted(["READY"] * 5 + [
              "INCOMPLETE", "RIGHTS_RESTRICTED", "HISTORICAL_ONLY",
              "UNSUPPORTED_MARKET", "DEFERRED"]))
    print()

    print("Engine staging safety:")
    staging = data.get("Engine staging", [])
    check("all staging rows commerce_blocked=TRUE",
          all(str(r["commerce_blocked"]) == "TRUE" for r in staging))
    check("no staging row is publicly visible",
          all(r["visibility"] in ("PRIVATE_DEMO", "STAFF_ONLY")
              for r in staging))
    print()

    print("CSV path (catalog-fixture-r2.csv):")
    with open(CSV_PATH, newline="", encoding="utf-8") as handle:
        csv_rows = list(csv.DictReader(handle))
    csv_by_tab: dict[str, int] = {}
    for row in csv_rows:
        csv_by_tab[row["tab"]] = csv_by_tab.get(row["tab"], 0) + 1
    check("csv total rows == xlsx total rows",
          len(csv_rows) == sum(len(r) for r in data.values()))
    check("csv per-tab counts match xlsx",
          all(csv_by_tab.get(tab, 0) == len(data.get(tab, []))
              for tab in EXPECTED_TABS))
    injection_csv = [r for r in csv_rows
                     if r.get("external_id") == "EVT-9003"]
    check("csv carries the injection cell neutralized with leading apostrophe",
          len(injection_csv) == 1
          and injection_csv[0]["notes"] == NEUTRALIZED_FORMULA)
    print()

    print("-" * 60)
    if failures:
        print(f"RESULT: FAIL ({len(failures)} failed checks)")
        for item in failures:
            print(f"  - {item}")
        return 1
    print("RESULT: PASS — all tab counts, directive records and edge cases "
          "verified in both xlsx and csv.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
