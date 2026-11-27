#!/usr/bin/env python3
"""
generate-fixture.py — Task 1-b (Agent B), programme TH-CATALOG-INGEST-UX-01-LR01-R2.

Builds the DIRECTIVE-DERIVED DEMONSTRATION FIXTURE for the catalog ingestion work:

  - catalog-fixture-r2.xlsx  : 15 tabs, same tab names/order as the workbook
  - catalog-fixture-r2.csv   : flattened single CSV with a leading `tab` column
                               (same rows; formula-injection cells neutralized)

THIS IS NOT THE GOOGLE WORKBOOK SNAPSHOT. The live workbook
(id 1AUnP1GEbkIOWu2wD5awp3YOHz1fn_-Jtx1zBlxcrc5o) is inaccessible from this
machine (401 sign-in) and was never accessed. All attribute values below are
synthetic, realistic-but-fixture data derived from directive sections 4,
7.1/7.3/7.4/7.5 and 11 (scenarios 1/3/4/5/8/9). See fixtures/README.md and
platform/ops/research/catalog-ingest-data-contract-2026-11-26.md.

Deterministic: fixed GENERATED_AT, fixed row order — re-runs reproduce the
same content, so the import/reconciliation path can be replayed idempotently.

Usage:  python3 generate-fixture.py   (from this directory or anywhere)
"""

from __future__ import annotations

import csv
import os

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

HERE = os.path.dirname(os.path.abspath(__file__))
XLSX_PATH = os.path.join(HERE, "catalog-fixture-r2.xlsx")
CSV_PATH = os.path.join(HERE, "catalog-fixture-r2.csv")

GENERATED_AT = "2026-11-26"
FIXTURE_URL_BASE = "https://fixture.example"

# The deliberate formula-injection payload (edge case, contract §3.5).
INJECTION_FORMULA = '=HYPERLINK("http://evil.example","click")'

# ---------------------------------------------------------------------------
# Tab 1: Read me — documentation / provenance
# ---------------------------------------------------------------------------
READ_ME_COLS = ["key", "value", "notes"]
READ_ME_ROWS = [
    ("fixture_label",
     "DIRECTIVE-DERIVED DEMONSTRATION FIXTURE — NOT THE GOOGLE WORKBOOK SNAPSHOT",
     "Stands in for the Owner workbook until a real export replaces it."),
    ("programme", "TH-CATALOG-INGEST-UX-01-LR01-R2",
     "Task 1-b (Agent B — Data Intelligence & Workbook Normalization Specialist)."),
    ("generated_by", "mini-services/engine-core/fixtures/generate-fixture.py",
     "Deterministic openpyxl generator; re-runs reproduce identical content."),
    ("generated_at", GENERATED_AT,
     "Fixed date for reproducibility (no wall-clock values embedded)."),
    ("provenance",
     "Directive sections 4, 7.1/7.3/7.4/7.5 and 11 (scenarios 1/3/4/5/8/9)",
     "The live workbook returned 401 sign-in and was NOT accessed; no real "
     "workbook contents are represented here."),
    ("replacement",
     "Owner exports the real workbook as .xlsx and imports it via the admin "
     "catalog-import API; one reconciliation pass per the data contract.",
     "Drop-in replacement for this fixture; see "
     "platform/ops/research/catalog-ingest-data-contract-2026-11-26.md."),
    ("tabs",
     "15: Read me, Master events, Organizations, Editions, Pricing, Venues, "
     "Contacts, Outreach, Demo catalogue, Engine staging, OCR intake, "
     "Sources, Research queue, Repo mapping, Dictionary",
     "Same tab names and order as the workbook."),
    ("edge_cases",
     "exact duplicate OCR-0009 pair; EVT-9001 missing date; PRC-0011 currency "
     "'ZWL99'; EVT-9003 formula-injection notes; EVT-9002 unsupported market "
     "(BR); EDT-0001 historical past-dated edition; EVT-9004 undated future "
     "series; PRC-0012 year-only date; ORG-0004/ORG-0008 alias variants",
     "Traceability table in data contract §6."),
    ("data_volume", "146 entity rows + 44 documentation/reference rows (190 total)",
     "The real workbook snapshot has ~906 populated records; this fixture is "
     "a labelled subset for exercising the ingestion contract."),
]

# ---------------------------------------------------------------------------
# Tab 2: Master events — 16 directive-named records + 4 internal validation rows
# ---------------------------------------------------------------------------
MASTER_COLS = [
    "external_id", "name", "sector", "entity_type", "city", "country",
    "timezone", "primary_currency", "organizer_org_id", "market_scope",
    "date_status", "date_local", "series_parent_id", "status", "source_id",
    "source_url", "evidence_class", "notes",
]
MASTER_ROWS = [
    ("EVT-0001", "Unplugged Zimbabwe", "music", "BRAND", "Harare", "ZW",
     "Africa/Harare", "USD", "ORG-0001", "OPERATIONAL_MARKET", "DATED",
     "2026-12-18", "", "ACTIVE", "SRC-0001",
     FIXTURE_URL_BASE + "/unplugged-zimbabwe", "OBSERVATION",
     "Recurring live-music brand; dated editions observed on official channels."),
    ("EVT-0002", "Mega Doek & Slay", "music", "BRAND", "Bulawayo", "ZW",
     "Africa/Harare", "USD", "ORG-0002", "OPERATIONAL_MARKET",
     "UNDATED_FUTURE", "", "", "ACTIVE", "SRC-0007",
     FIXTURE_URL_BASE + "/mega-doek-slay", "OBSERVATION",
     "Announced as returning; no date or venue observed (demo candidate INCOMPLETE)."),
    ("EVT-0003", "Kadoma Music Festival", "festival", "BRAND", "Kadoma", "ZW",
     "Africa/Harare", "USD", "", "OPERATIONAL_MARKET", "DATED",
     "2027-06-12", "", "ACTIVE", "SRC-0007",
     FIXTURE_URL_BASE + "/kadoma-music-festival", "OBSERVATION",
     "Organizer not yet linked; research task pending."),
    ("EVT-0004", "Shoko Festival", "festival", "SERIES", "Harare", "ZW",
     "Africa/Harare", "USD", "ORG-0003", "OPERATIONAL_MARKET", "RECURRING",
     "", "", "ACTIVE", "SRC-0002", FIXTURE_URL_BASE + "/shoko", "OBSERVATION",
     "Parent series; annual editions 2024, 2025 and 2027 (planned) are on the "
     "Editions tab — never merged into one saleable event."),
    ("EVT-0010", "Zimbabwe Agricultural Show", "exhibition", "SERIES",
     "Harare", "ZW", "Africa/Harare", "USD", "ORG-0005", "OPERATIONAL_MARKET",
     "RECURRING", "", "", "ACTIVE", "SRC-0003", FIXTURE_URL_BASE + "/zas",
     "VERIFIED_FACT", "Annual exhibition; editions 2026 (historical) and 2027 (planned)."),
    ("EVT-0011", "Zimbabwe International Trade Fair", "exhibition", "SERIES",
     "Bulawayo", "ZW", "Africa/Harare", "USD", "ORG-0006", "OPERATIONAL_MARKET",
     "RECURRING", "", "", "ACTIVE", "SRC-0004", FIXTURE_URL_BASE + "/zitf",
     "VERIFIED_FACT", "Parent series; editions on the Editions tab."),
    ("EVT-0014", "Jacaranda Music Festival", "festival", "SERIES", "Harare",
     "ZW", "Africa/Harare", "USD", "ORG-0007", "OPERATIONAL_MARKET",
     "RECURRING", "", "", "ACTIVE", "SRC-0005", FIXTURE_URL_BASE + "/jacaranda",
     "OBSERVATION", "Parent series; note organization alias variant ORG-0008."),
    ("EVT-0030", "Victoria Falls Carnival", "festival", "SERIES",
     "Victoria Falls", "ZW", "Africa/Harare", "USD", "ORG-0009",
     "OPERATIONAL_MARKET", "DATED", "2026-12-29", "", "ACTIVE", "SRC-0006",
     FIXTURE_URL_BASE + "/vfc", "VERIFIED_FACT",
     "Next known edition 2026-12-29 to 2026-12-31 (see Editions tab)."),
    ("EVT-0103", "Warriors home internationals (football)", "sports", "SERIES",
     "Harare", "ZW", "Africa/Harare", "USD", "ORG-0010", "OPERATIONAL_MARKET",
     "RECURRING", "", "", "ACTIVE", "SRC-0010", FIXTURE_URL_BASE + "/warriors",
     "OBSERVATION", "National-team fixture portfolio: dated internationals are "
     "editions, not one ticketable event."),
    ("EVT-0104", "Castle Lager Premier Soccer League", "sports", "LEAGUE", "",
     "ZW", "Africa/Harare", "USD", "ORG-0011", "OPERATIONAL_MARKET",
     "RECURRING", "", "", "ACTIVE", "SRC-0010", FIXTURE_URL_BASE + "/psl",
     "OBSERVATION", "League brand is the series; individual dated fixtures are "
     "editions (league-vs-fixture separation)."),
    ("EVT-0110", "Zimbabwe cricket home series", "sports", "SERIES", "Harare",
     "ZW", "Africa/Harare", "USD", "ORG-0012", "OPERATIONAL_MARKET",
     "RECURRING", "", "", "ACTIVE", "SRC-0011", FIXTURE_URL_BASE + "/zim-cricket",
     "OBSERVATION", "Home international series; representative fixture on the "
     "Editions tab."),
    ("EVT-0138", "Zimfest Live UK", "festival", "SERIES", "London", "GB",
     "Europe/London", "GBP", "ORG-0013", "RESEARCH_ONLY", "RECURRING",
     "2027-07-31", "", "ACTIVE", "SRC-0012", FIXTURE_URL_BASE + "/zimfest-uk",
     "OBSERVATION", "Diaspora market (GB): research and private demo only; "
     "no live-market sales."),
    ("EVT-0141", "Zimbabwe Achievers Awards Australia", "awards", "SERIES",
     "Perth", "AU", "Australia/Perth", "AUD", "ORG-0014", "RESEARCH_ONLY",
     "RECURRING", "", "", "ACTIVE", "SRC-0012", FIXTURE_URL_BASE + "/zaa-au",
     "OBSERVATION", "Diaspora market (AU); most recent observed edition is "
     "historical (demo HISTORICAL_ONLY)."),
    ("EVT-0142", "Zimbabwe Achievers Middle East Gala", "gala", "SERIES",
     "Dubai", "AE", "Asia/Dubai", "AED", "ORG-0014", "RESEARCH_ONLY",
     "RECURRING", "2027-03-05", "", "ACTIVE", "SRC-0012",
     FIXTURE_URL_BASE + "/zaa-me", "OBSERVATION", "Diaspora market (AE)."),
    ("EVT-0154", "ZimConnect North America", "gala", "BRAND", "New York",
     "US", "America/New_York", "USD", "", "RESEARCH_ONLY", "UNDATED_FUTURE",
     "", "", "ACTIVE", "SRC-0009", FIXTURE_URL_BASE + "/zimconnect-na",
     "OBSERVATION", "Diaspora market (US); organizer not yet linked."),
    ("EVT-0165", "Sanganai/Hlanganani Tourism Expo", "exhibition", "SERIES",
     "Bulawayo", "ZW", "Africa/Harare", "USD", "", "OPERATIONAL_MARKET",
     "RECURRING", "", "", "ACTIVE", "SRC-0007", FIXTURE_URL_BASE + "/sanganai",
     "OBSERVATION", "Tourism-authority expo; organizer unlinked and artwork "
     "rights unresolved (demo RIGHTS_RESTRICTED)."),
    # --- internal fixture rows exercising validation paths -------------------
    ("EVT-9001", "Zim Diaspora Music Showcase Johannesburg (fixture)", "music",
     "BRAND", "Johannesburg", "ZA", "Africa/Johannesburg", "ZAR", "",
     "OPERATIONAL_MARKET", "MISSING", "", "", "ACTIVE", "SRC-0008",
     FIXTURE_URL_BASE + "/joburg-showcase", "OBSERVATION",
     "FIXTURE EDGE: event row with missing date (date cell absent in source row)."),
    ("EVT-9002", "São Paulo Zimbabwean Arts Showcase (fixture)", "festival",
     "BRAND", "São Paulo", "BR", "America/Sao_Paulo", "BRL", "",
     "RESEARCH_ONLY", "DATED", "2027-08-14", "", "ACTIVE", "SRC-0008",
     FIXTURE_URL_BASE + "/sp-arts", "OBSERVATION",
     "FIXTURE EDGE: unsupported-market country (BR outside operational + "
     "research matrix); quarantined on ingest."),
    ("EVT-9003", "Injection Probe Event (fixture)", "music", "BRAND",
     "Harare", "ZW", "Africa/Harare", "USD", "", "OPERATIONAL_MARKET",
     "DATED", "2027-04-01", "", "ACTIVE", "SRC-0008",
     FIXTURE_URL_BASE + "/injection-probe", "OBSERVATION", INJECTION_FORMULA),
    ("EVT-9004", "Future Series Without Dates (fixture)", "festival",
     "SERIES", "Harare", "ZW", "Africa/Harare", "USD", "",
     "OPERATIONAL_MARKET", "UNDATED_FUTURE", "", "", "ACTIVE", "SRC-0008",
     FIXTURE_URL_BASE + "/undated-series", "OBSERVATION",
     "FIXTURE EDGE: undated future series (announced as returning; no edition "
     "dates observed — editions must not be invented)."),
]

# ---------------------------------------------------------------------------
# Tab 3: Organizations — 14 rows incl. two alias variants (dedup exercise)
# ---------------------------------------------------------------------------
ORG_COLS = [
    "external_id", "name", "legal_name", "alias_of", "org_type", "sector",
    "city", "country", "priority", "lead_stage", "website", "source_id",
    "evidence_class", "notes",
]
ORG_ROWS = [
    ("ORG-0001", "Unplugged Zimbabwe Live", "Unplugged Zimbabwe Live (Pvt) Ltd",
     "", "PROMOTER", "music", "Harare", "ZW", "HIGH", "RESEARCHING",
     FIXTURE_URL_BASE + "/unplugged-zw", "SRC-0001", "OBSERVATION", ""),
    ("ORG-0002", "Doek & Slay Entertainment", "", "", "PROMOTER", "music",
     "Bulawayo", "ZW", "MEDIUM", "NEW", "", "SRC-0007", "OBSERVATION",
     "No public registration record matched yet."),
    ("ORG-0003", "Shoko Festival Trust", "Shoko Festival Trust", "",
     "FOUNDATION", "festival", "Harare", "ZW", "HIGH", "UNCONTACTED",
     FIXTURE_URL_BASE + "/shoko", "SRC-0002", "VERIFIED_FACT", ""),
    ("ORG-0004", "Shoko Festival (Pvt) Ltd", "", "ORG-0003", "PROMOTER",
     "festival", "Harare", "ZW", "HIGH", "UNCONTACTED", "", "SRC-0009",
     "OBSERVATION",
     "ALIAS VARIANT of ORG-0003 (name-form variant in a public directory); "
     "dedup review required — never auto-merged."),
    ("ORG-0005", "Zimbabwe Agricultural Society", "Zimbabwe Agricultural "
     "Society", "", "ASSOCIATION", "exhibition", "Harare", "ZW", "HIGH",
     "UNCONTACTED", FIXTURE_URL_BASE + "/zas", "SRC-0003", "VERIFIED_FACT", ""),
    ("ORG-0006", "Zimbabwe International Trade Fair Company", "ZITF Company",
     "", "ASSOCIATION", "exhibition", "Bulawayo", "ZW", "HIGH", "UNCONTACTED",
     FIXTURE_URL_BASE + "/zitf", "SRC-0004", "VERIFIED_FACT", ""),
    ("ORG-0007", "Jacaranda Culture & Music Trust", "", "", "FOUNDATION",
     "festival", "Harare", "ZW", "MEDIUM", "UNCONTACTED",
     FIXTURE_URL_BASE + "/jacaranda", "SRC-0005", "OBSERVATION", ""),
    ("ORG-0008", "Jacaranda Music Festival Trust", "", "ORG-0007",
     "FOUNDATION", "festival", "Harare", "ZW", "MEDIUM", "UNCONTACTED", "",
     "SRC-0008", "OBSERVATION",
     "ALIAS VARIANT of ORG-0007; probable duplicate for reviewer merge decision."),
    ("ORG-0009", "Victoria Falls Carnival (Pvt) Ltd", "", "", "PROMOTER",
     "festival", "Victoria Falls", "ZW", "HIGH", "UNCONTACTED",
     FIXTURE_URL_BASE + "/vfc", "SRC-0006", "VERIFIED_FACT", ""),
    ("ORG-0010", "Zimbabwe Football Association", "ZIFA", "",
     "GOVERNING_BODY", "sports", "Harare", "ZW", "MEDIUM", "UNCONTACTED",
     FIXTURE_URL_BASE + "/zifa", "SRC-0010", "VERIFIED_FACT", ""),
    ("ORG-0011", "Premier Soccer League (Zimbabwe)", "", "", "LEAGUE_BODY",
     "sports", "Harare", "ZW", "MEDIUM", "UNCONTACTED",
     FIXTURE_URL_BASE + "/psl", "SRC-0010", "VERIFIED_FACT",
     "League body; fixtures are edition-level, not org-level."),
    ("ORG-0012", "Zimbabwe Cricket", "Zimbabwe Cricket (Pvt) Ltd", "",
     "GOVERNING_BODY", "sports", "Harare", "ZW", "MEDIUM", "CONTACTED",
     FIXTURE_URL_BASE + "/zim-cricket", "SRC-0011", "VERIFIED_FACT",
     "Outreach OUT-0011 records the contact attempt."),
    ("ORG-0013", "Zimfest Live (UK) Ltd", "", "", "PROMOTER", "festival",
     "London", "GB", "MEDIUM", "UNCONTACTED", FIXTURE_URL_BASE + "/zimfestlive",
     "SRC-0012", "OBSERVATION", "Diaspora research target (GB)."),
    ("ORG-0014", "Zimbabwe Achievers Awards Group", "", "", "PROMOTER",
     "awards", "London", "GB", "MEDIUM", "UNCONTACTED",
     FIXTURE_URL_BASE + "/zaa", "SRC-0012", "OBSERVATION",
     "Runs the AU and ME gala editions; diaspora research target."),
]

# ---------------------------------------------------------------------------
# Tab 4: Editions — 18 rows; series get multiple annual editions
# ---------------------------------------------------------------------------
EDITION_COLS = [
    "external_id", "event_id", "edition_label", "date_local", "time_local",
    "end_date_local", "timezone", "venue_id", "city", "country", "status",
    "price_ref", "capacity_observed", "source_id", "evidence_class", "notes",
]
EDITION_ROWS = [
    ("EDT-0001", "EVT-0004", "Shoko Festival 2024", "2024-09-27", "16:00",
     "2024-09-29", "Africa/Harare", "VEN-0001", "Harare", "ZW", "HISTORICAL",
     "", 8000, "SRC-0002", "LEGACY_OBSERVATION",
     "FIXTURE EDGE: historical past-dated edition observation."),
    ("EDT-0002", "EVT-0004", "Shoko Festival 2025", "2025-09-26", "16:00",
     "2025-09-28", "Africa/Harare", "VEN-0001", "Harare", "ZW", "HISTORICAL",
     "", 8000, "SRC-0002", "LEGACY_OBSERVATION", ""),
    ("EDT-0003", "EVT-0004", "Shoko Festival 2027 (planned)", "2027-09-24",
     "", "", "Africa/Harare", "VEN-0001", "Harare", "ZW", "PROVISIONAL",
     "PRC-0002", "", "SRC-0002", "OBSERVATION",
     "Planned date observed; start time unknown and must not be inferred."),
    ("EDT-0004", "EVT-0014", "Jacaranda Music Festival 2025", "2025-10-17",
     "14:00", "", "Africa/Harare", "VEN-0001", "Harare", "ZW", "HISTORICAL",
     "", 8000, "SRC-0005", "LEGACY_OBSERVATION", ""),
    ("EDT-0005", "EVT-0014", "Jacaranda Music Festival 2027 (planned)",
     "2027-10-15", "", "", "Africa/Harare", "VEN-0001", "Harare", "ZW",
     "PROVISIONAL", "PRC-0003", "", "SRC-0005", "OBSERVATION", ""),
    ("EDT-0006", "EVT-0030", "Victoria Falls Carnival 2025/26", "2025-12-29",
     "18:00", "2025-12-31", "Africa/Harare", "VEN-0002", "Victoria Falls",
     "ZW", "HISTORICAL", "PRC-0011", 12000, "SRC-0006", "LEGACY_OBSERVATION",
     "Price observation PRC-0011 carries the invalid currency cell (ZWL99)."),
    ("EDT-0007", "EVT-0030", "Victoria Falls Carnival 2026", "2026-12-29",
     "18:00", "2026-12-31", "Africa/Harare", "VEN-0002", "Victoria Falls",
     "ZW", "CONFIRMED", "PRC-0001", 12000, "SRC-0006", "VERIFIED_FACT",
     "Demo candidate DEM-0001 (READY) renders from this edition."),
    ("EDT-0008", "EVT-0011", "ZITF 2026", "2026-04-28", "", "2026-05-02",
     "Africa/Harare", "VEN-0008", "Bulawayo", "ZW", "HISTORICAL", "", 30000,
     "SRC-0004", "LEGACY_OBSERVATION", ""),
    ("EDT-0009", "EVT-0011", "ZITF 2027 (planned)", "2027-04-27", "",
     "2027-05-01", "Africa/Harare", "VEN-0008", "Bulawayo", "ZW",
     "PROVISIONAL", "PRC-0004", "", "SRC-0004", "OBSERVATION", ""),
    ("EDT-0010", "EVT-0010", "Zimbabwe Agricultural Show 2026", "2026-08-24",
     "", "2026-08-29", "Africa/Harare", "VEN-0007", "Harare", "ZW",
     "HISTORICAL", "", 25000, "SRC-0003", "LEGACY_OBSERVATION", ""),
    ("EDT-0011", "EVT-0010", "Zimbabwe Agricultural Show 2027 (planned)",
     "2027-08-23", "", "2027-08-28", "Africa/Harare", "VEN-0007", "Harare",
     "ZW", "PROVISIONAL", "PRC-0005", "", "SRC-0003", "OBSERVATION", ""),
    ("EDT-0012", "EVT-0104",
     "Castle PSL: Dynamos vs Highlanders (representative fixture)",
     "2026-12-06", "15:00", "", "Africa/Harare", "VEN-0004", "Harare", "ZW",
     "CONFIRMED", "PRC-0010", 35000, "SRC-0010", "VERIFIED_FACT",
     "League-vs-fixture separation: the league (EVT-0104) is the series; this "
     "dated fixture is an edition."),
    ("EDT-0013", "EVT-0103",
     "Warriors vs Namibia — AFCON qualifier (representative fixture)",
     "2027-03-27", "15:00", "", "Africa/Harare", "VEN-0003", "Harare", "ZW",
     "PROVISIONAL", "", 60000, "SRC-0010", "OBSERVATION",
     "Representative fixture; subject to federation confirmation (demo DEFERRED)."),
    ("EDT-0014", "EVT-0110", "Zimbabwe vs Ireland T20I (representative)",
     "2026-12-17", "10:00", "", "Africa/Harare", "VEN-0005", "Harare", "ZW",
     "CONFIRMED", "PRC-0012", 6000, "SRC-0011", "VERIFIED_FACT",
     "Price observation PRC-0012 carries the year-only ambiguous date."),
    ("EDT-0015", "EVT-0138", "Zimfest Live UK 2027", "2027-07-31", "12:00",
     "", "Europe/London", "VEN-0009", "London", "GB", "PROVISIONAL",
     "PRC-0006", 45000, "SRC-0012", "OBSERVATION",
     "Diaspora edition (GBP, Europe/London); research/demo only."),
    ("EDT-0016", "EVT-0141", "Zimbabwe Achievers Awards Australia 2026",
     "2026-05-30", "18:30", "", "Australia/Perth", "VEN-0010", "Perth", "AU",
     "HISTORICAL", "PRC-0007", 1500, "SRC-0012", "LEGACY_OBSERVATION",
     "Most recent observed AU edition is past — demo HISTORICAL_ONLY."),
    ("EDT-0017", "EVT-0142", "ZAA Middle East Gala 2027 (planned)",
     "2027-03-05", "19:00", "", "Asia/Dubai", "VEN-0011", "Dubai", "AE",
     "PROVISIONAL", "PRC-0008", 1200, "SRC-0012", "OBSERVATION", ""),
    ("EDT-0018", "EVT-0142", "ZAA Middle East Gala 2026", "2026-03-06",
     "19:00", "", "Asia/Dubai", "VEN-0011", "Dubai", "AE", "HISTORICAL", "",
     1200, "SRC-0012", "LEGACY_OBSERVATION", ""),
]

# ---------------------------------------------------------------------------
# Tab 5: Pricing — 12 source-observed rows; one invalid currency, one
# year-only ambiguous date; amounts are INTEGER MINOR UNITS (contract §3.3)
# ---------------------------------------------------------------------------
PRICING_COLS = [
    "external_id", "edition_id", "event_id", "tier_label", "observation_type",
    "currency", "minor_unit_exponent", "amount_min", "amount_max",
    "observed_at", "price_basis", "source_id", "notes",
]
PRICING_ROWS = [
    ("PRC-0001", "EDT-0007", "EVT-0030", "General access", "SOURCE_OBSERVED",
     "USD", 2, 2000, 15000, "2026-11-01", "ADVANCE", "SRC-0006",
     "Source-observed range for VFC 2026 (USD 20.00–150.00 major units)."),
    ("PRC-0002", "EDT-0003", "EVT-0004", "General access", "SOURCE_OBSERVED",
     "USD", 2, 1000, 6000, "2026-10-20", "ADVANCE", "SRC-0002",
     "Shoko 2027 planned-edition price observation (USD 10.00–60.00)."),
    ("PRC-0003", "EDT-0005", "EVT-0014", "General access", "SOURCE_OBSERVED",
     "USD", 2, 1500, 8000, "2026-10-02", "DOOR", "SRC-0005", ""),
    ("PRC-0004", "EDT-0009", "EVT-0011", "Visitor day pass", "SOURCE_OBSERVED",
     "USD", 2, 500, 3000, "2026-05-12", "ADVANCE", "SRC-0004", ""),
    ("PRC-0005", "EDT-0011", "EVT-0010", "Gate entry", "SOURCE_OBSERVED",
     "USD", 2, 300, 1000, "2026-08-10", "DOOR", "SRC-0003", ""),
    ("PRC-0006", "EDT-0015", "EVT-0138", "General admission",
     "SOURCE_OBSERVED", "GBP", 2, 4500, 9500, "2026-11-02", "ADVANCE",
     "SRC-0012",
     "Diaspora price observation (GBP 45.00–95.00); NOT an authorized offer."),
    ("PRC-0007", "EDT-0016", "EVT-0141", "Gala table (per seat)",
     "SOURCE_OBSERVED", "AUD", 2, 12000, 25000, "2026-06-15", "TABLE",
     "SRC-0012", "ZAA AU historical edition observation (AUD 120.00–250.00)."),
    ("PRC-0008", "EDT-0017", "EVT-0142", "Gala table", "SOURCE_OBSERVED",
     "AED", 2, 30000, 90000, "2026-11-05", "TABLE", "SRC-0012",
     "AED amounts in minor units (fils)."),
    ("PRC-0009", "", "EVT-9001", "General access", "SOURCE_OBSERVED",
     "ZAR", 2, 25000, 45000, "2026-11-18", "DOOR", "SRC-0008",
     "Event-level observation with no dated edition (event date missing)."),
    ("PRC-0010", "EDT-0012", "EVT-0104", "Terrace", "SOURCE_OBSERVED",
     "USD", 2, 500, 2000, "2026-11-20", "ADVANCE", "SRC-0010", ""),
    ("PRC-0011", "EDT-0006", "EVT-0030", "New Year bundle", "SOURCE_OBSERVED",
     "ZWL99", "", 1000, 6000, "2025-12-30", "UNSPECIFIED", "SRC-0006",
     "FIXTURE EDGE: invalid currency cell 'ZWL99' (non-ISO-4217) — quarantine "
     "INVALID_CURRENCY; minor-unit exponent not derivable."),
    ("PRC-0012", "EDT-0014", "EVT-0110", "Grandstand", "SOURCE_OBSERVED",
     "USD", 2, 200, 1000, "2025", "UNSPECIFIED", "SRC-0011",
     "FIXTURE EDGE: year-only observed_at '2025' — ambiguous date "
     "(precision YEAR; UTC not derivable)."),
]

# ---------------------------------------------------------------------------
# Tab 6: Venues — 12 rows
# ---------------------------------------------------------------------------
VENUE_COLS = [
    "external_id", "name", "venue_type", "city", "country", "timezone",
    "capacity_observed", "address_observed", "source_id", "evidence_class",
    "notes",
]
VENUE_ROWS = [
    ("VEN-0001", "Harare Gardens", "OPEN_AIR", "Harare", "ZW",
     "Africa/Harare", 8000, "Observed: central Harare", "SRC-0002",
     "OBSERVATION", ""),
    ("VEN-0002", "Victoria Falls Showgrounds", "OPEN_AIR", "Victoria Falls",
     "ZW", "Africa/Harare", 12000, "", "SRC-0006", "OBSERVATION",
     "Capacity figures conflict across sources — see RSQ-0005."),
    ("VEN-0003", "National Sports Stadium", "STADIUM", "Harare", "ZW",
     "Africa/Harare", 60000, "", "SRC-0010", "VERIFIED_FACT", ""),
    ("VEN-0004", "Rufaro Stadium", "STADIUM", "Harare", "ZW",
     "Africa/Harare", 35000, "", "SRC-0010", "VERIFIED_FACT", ""),
    ("VEN-0005", "Harare Sports Club", "GROUND", "Harare", "ZW",
     "Africa/Harare", 6000, "", "SRC-0011", "VERIFIED_FACT", ""),
    ("VEN-0006", "Queens Sports Club", "GROUND", "Bulawayo", "ZW",
     "Africa/Harare", 9000, "", "SRC-0011", "VERIFIED_FACT", ""),
    ("VEN-0007", "Zimbabwe Exhibition Park", "EXHIBITION_PARK", "Harare",
     "ZW", "Africa/Harare", 25000, "", "SRC-0003", "VERIFIED_FACT", ""),
    ("VEN-0008", "ZITF Exhibition Grounds", "CONVENTION_CENTRE", "Bulawayo",
     "ZW", "Africa/Harare", 30000, "", "SRC-0004", "VERIFIED_FACT", ""),
    ("VEN-0009", "Finsbury Park", "OPEN_AIR", "London", "GB",
     "Europe/London", 45000, "", "SRC-0012", "OBSERVATION",
     "Diaspora venue (GB); research only."),
    ("VEN-0010", "Perth Convention and Exhibition Centre", "CONVENTION_CENTRE",
     "Perth", "AU", "Australia/Perth", 5000, "", "SRC-0012", "OBSERVATION",
     "Diaspora venue (AU); research only."),
    ("VEN-0011", "Dubai Marina Conference Centre", "BALLROOM", "Dubai", "AE",
     "Asia/Dubai", 1200, "", "SRC-0012", "OBSERVATION",
     "Diaspora venue (AE); research only."),
    ("VEN-0012", "Johannesburg City Hall", "HALL", "Johannesburg", "ZA",
     "Africa/Johannesburg", 1200, "", "SRC-0008", "OBSERVATION",
     "Associated with undated fixture event EVT-9001."),
]

# ---------------------------------------------------------------------------
# Tab 7: Contacts — 6 rows, public-domain published channels only
# ---------------------------------------------------------------------------
CONTACT_COLS = [
    "external_id", "org_id", "contact_point", "role", "public_email",
    "public_phone", "evidence", "source_id", "notes",
]
CONTACT_ROWS = [
    ("CON-0001", "ORG-0003", "General enquiries", "Published enquiries desk",
     "info@shokofestival.example", "", "PUBLISHED_OFFICIAL", "SRC-0002",
     "Public-domain published contact channel only; no personal data stored."),
    ("CON-0002", "ORG-0005", "Exhibitor enquiries", "Published enquiries desk",
     "info@zas.example", "", "PUBLISHED_OFFICIAL", "SRC-0003",
     "Public-domain office channel; phone never fabricated."),
    ("CON-0003", "ORG-0006", "Trade enquiries", "Published enquiries desk",
     "info@zitf.example", "", "PUBLISHED_OFFICIAL", "SRC-0004", ""),
    ("CON-0004", "ORG-0009", "General enquiries", "Published enquiries desk",
     "info@vicfallscarnival.example", "", "PUBLISHED_OFFICIAL", "SRC-0006", ""),
    ("CON-0005", "ORG-0013", "General enquiries", "Published enquiries desk",
     "info@zimfestlive.example", "", "PUBLISHED_OFFICIAL", "SRC-0012",
     "Diaspora org; published channel only."),
    ("CON-0006", "ORG-0014", "Nominations desk", "Published enquiries desk",
     "info@zaa.example", "", "PUBLISHED_OFFICIAL", "SRC-0012", ""),
]

# ---------------------------------------------------------------------------
# Tab 8: Outreach — 14 rows; workbook truth: most are UNCONTACTED
# ---------------------------------------------------------------------------
OUTREACH_COLS = [
    "external_id", "org_id", "event_id", "channel", "status",
    "last_attempt_date", "next_action", "owner", "source_id", "notes",
]
OUTREACH_ROWS = [
    ("OUT-0001", "ORG-0003", "EVT-0004", "email", "UNCONTACTED", "",
     "Draft introduction + private demo invite", "staff.j (fixture)",
     "SRC-0002", "Workbook records organization as uncontacted."),
    ("OUT-0002", "ORG-0005", "EVT-0010", "email", "UNCONTACTED", "",
     "Draft exhibitor-services pitch", "staff.j (fixture)", "SRC-0003", ""),
    ("OUT-0003", "ORG-0006", "EVT-0011", "email", "UNCONTACTED", "",
     "Draft trade-fair services pitch", "staff.k (fixture)", "SRC-0004", ""),
    ("OUT-0004", "ORG-0009", "EVT-0030", "email", "UNCONTACTED", "",
     "Send 2026 edition pitch pack", "staff.j (fixture)", "SRC-0006", ""),
    ("OUT-0005", "ORG-0007", "EVT-0014", "email", "UNCONTACTED", "",
     "Resolve org alias first (ORG-0008)", "staff.k (fixture)", "SRC-0005", ""),
    ("OUT-0006", "ORG-0001", "EVT-0001", "email", "CONTACTED", "2026-11-10",
     "Await reply; 7-day follow-up", "staff.j (fixture)", "SRC-0001",
     "One introduction email sent; no reply recorded — no partnership implied."),
    ("OUT-0007", "ORG-0013", "EVT-0138", "email", "UNCONTACTED", "",
     "Draft diaspora research introduction", "staff.k (fixture)",
     "SRC-0012", ""),
    ("OUT-0008", "ORG-0014", "EVT-0142", "email", "UNCONTACTED", "",
     "Draft diaspora research introduction", "staff.k (fixture)",
     "SRC-0012", ""),
    ("OUT-0009", "ORG-0010", "EVT-0103", "email", "UNCONTACTED", "",
     "Identify federation commercial contact", "staff.j (fixture)",
     "SRC-0010", ""),
    ("OUT-0010", "ORG-0011", "EVT-0104", "email", "UNCONTACTED", "",
     "Draft league ticketing discussion outline", "staff.j (fixture)",
     "SRC-0010", ""),
    ("OUT-0011", "ORG-0012", "EVT-0110", "email", "CONTACTED", "2026-11-18",
     "Second follow-up pending", "staff.k (fixture)", "SRC-0011",
     "Contact attempt logged with date (CONTACTED requires last_attempt_date)."),
    ("OUT-0012", "ORG-0002", "EVT-0002", "whatsapp", "UNCONTACTED", "",
     "Obtain 2027 date/venue before contact", "staff.k (fixture)",
     "SRC-0007", ""),
    ("OUT-0013", "", "EVT-0165", "email", "UNCONTACTED", "",
     "Identify ZTA contact point (see RSQ-0003)", "staff.j (fixture)",
     "SRC-0007", "Event-scoped row: organizer not yet linked."),
    ("OUT-0014", "", "EVT-0154", "email", "UNCONTACTED", "",
     "Identify ZimConnect NA organizer", "staff.k (fixture)", "SRC-0009",
     "Event-scoped row: organizer not yet linked."),
]

# ---------------------------------------------------------------------------
# Tab 9: Demo catalogue — 10 rows; mixed eligibility statuses
# ---------------------------------------------------------------------------
DEMO_COLS = [
    "external_id", "event_id", "candidate_title", "demo_status",
    "status_reason", "demo_scope", "prepared_at", "source_id", "notes",
]
DEMO_ROWS = [
    ("DEM-0001", "EVT-0030", "Victoria Falls Carnival 2026 — private preview",
     "READY", "Dated edition + venue + in-scope market + no rights block",
     "PRIVATE_PREVIEW_ONLY", "2026-11-24", "SRC-0006",
     "Pricing shown must be labelled SOURCE_OBSERVED or clearly fictional mock tiers."),
    ("DEM-0002", "EVT-0014", "Jacaranda Music Festival 2027 — private preview",
     "READY", "Dated planned edition + venue + in-scope market",
     "PRIVATE_PREVIEW_ONLY", "2026-11-24", "SRC-0005", ""),
    ("DEM-0003", "EVT-0011", "ZITF 2027 — private preview", "READY",
     "Dated planned edition + venue + in-scope market",
     "PRIVATE_PREVIEW_ONLY", "2026-11-24", "SRC-0004", ""),
    ("DEM-0004", "EVT-0104",
     "Castle PSL representative fixture — private preview", "READY",
     "Dated fixture edition + venue + in-scope market",
     "PRIVATE_PREVIEW_ONLY", "2026-11-24", "SRC-0010",
     "League-fixture separation respected; only the dated fixture is previewed."),
    ("DEM-0005", "EVT-0138", "Zimfest Live UK 2027 — private preview", "READY",
     "Dated diaspora edition + venue + RESEARCH_ONLY market",
     "PRIVATE_PREVIEW_ONLY", "2026-11-24", "SRC-0012",
     "Diaspora demo (GBP, Europe/London); no live-market sale implied."),
    ("DEM-0006", "EVT-0002", "Mega Doek & Slay — needs data", "INCOMPLETE",
     "No date or venue observed for the announced edition",
     "PRIVATE_PREVIEW_ONLY", "2026-11-24", "SRC-0007",
     "UI must show the gap, not a fabricated date/venue."),
    ("DEM-0007", "EVT-0165",
     "Sanganai/Hlanganani Tourism Expo — rights restricted",
     "RIGHTS_RESTRICTED", "Official artwork/logo rights not recorded",
     "PRIVATE_PREVIEW_ONLY", "2026-11-24", "SRC-0007",
     "Scenario 9: show the limitation instead of an approved image."),
    ("DEM-0008", "EVT-0141", "ZAA Australia 2026 — historical reference",
     "HISTORICAL_ONLY",
     "Most recent observed edition completed; no confirmed future edition",
     "PRIVATE_PREVIEW_ONLY", "2026-11-24", "SRC-0012",
     "Reference rendering only; never listed as upcoming."),
    ("DEM-0009", "EVT-9002", "São Paulo showcase — unsupported market",
     "UNSUPPORTED_MARKET", "Country outside operational + research matrix",
     "PRIVATE_PREVIEW_ONLY", "2026-11-24", "SRC-0008",
     "Preview prohibited; row retained for accounting (scenario 1)."),
    ("DEM-0010", "EVT-0103", "Warriors home internationals — deferred",
     "DEFERRED", "Federation fixture confirmation and authorization pending",
     "PRIVATE_PREVIEW_ONLY", "2026-11-24", "SRC-0010",
     "Deferred for an explicit documented reason."),
]

# ---------------------------------------------------------------------------
# Tab 10: Engine staging — 10 commerce-blocked, non-public staging rows
# ---------------------------------------------------------------------------
STAGING_COLS = [
    "external_id", "source_tab", "source_external_id", "staging_entity",
    "visibility", "commerce_blocked", "normalized_payload", "staged_at",
    "notes",
]
STAGING_ROWS = [
    ("STG-0001", "Demo catalogue", "DEM-0001", "DEMO_EVENT", "PRIVATE_DEMO",
     "TRUE",
     '{"title":"Victoria Falls Carnival 2026","edition_id":"EDT-0007",'
     '"city":"Victoria Falls","country":"ZW","timezone":"Africa/Harare",'
     '"date_local":"2026-12-29","currency":"USD"}',
     "2026-11-25", "Feeds the read-only demo preview adapter (Agent G)."),
    ("STG-0002", "Demo catalogue", "DEM-0002", "DEMO_EVENT", "PRIVATE_DEMO",
     "TRUE",
     '{"title":"Jacaranda Music Festival 2027","edition_id":"EDT-0005",'
     '"city":"Harare","country":"ZW","timezone":"Africa/Harare",'
     '"date_local":"2027-10-15","currency":"USD"}', "2026-11-25", ""),
    ("STG-0003", "Demo catalogue", "DEM-0003", "DEMO_EVENT", "PRIVATE_DEMO",
     "TRUE",
     '{"title":"ZITF 2027","edition_id":"EDT-0009","city":"Bulawayo",'
     '"country":"ZW","timezone":"Africa/Harare","date_local":"2027-04-27",'
     '"currency":"USD"}', "2026-11-25", ""),
    ("STG-0004", "Demo catalogue", "DEM-0004", "DEMO_EVENT", "PRIVATE_DEMO",
     "TRUE",
     '{"title":"Castle PSL: Dynamos vs Highlanders","edition_id":"EDT-0012",'
     '"city":"Harare","country":"ZW","timezone":"Africa/Harare",'
     '"date_local":"2026-12-06","currency":"USD"}', "2026-11-25", ""),
    ("STG-0005", "Demo catalogue", "DEM-0005", "DEMO_EVENT", "PRIVATE_DEMO",
     "TRUE",
     '{"title":"Zimfest Live UK 2027","edition_id":"EDT-0015","city":"London",'
     '"country":"GB","timezone":"Europe/London","date_local":"2027-07-31",'
     '"currency":"GBP"}', "2026-11-25", "Diaspora demo staging."),
    ("STG-0006", "Venues", "VEN-0002", "DEMO_VENUE", "PRIVATE_DEMO", "TRUE",
     '{"name":"Victoria Falls Showgrounds","city":"Victoria Falls",'
     '"country":"ZW","timezone":"Africa/Harare","capacity_observed":12000}',
     "2026-11-25", ""),
    ("STG-0007", "Venues", "VEN-0009", "DEMO_VENUE", "PRIVATE_DEMO", "TRUE",
     '{"name":"Finsbury Park","city":"London","country":"GB",'
     '"timezone":"Europe/London","capacity_observed":45000}',
     "2026-11-25", ""),
    ("STG-0008", "Organizations", "ORG-0009", "DEMO_ORG", "STAFF_ONLY",
     "TRUE",
     '{"name":"Victoria Falls Carnival (Pvt) Ltd","city":"Victoria Falls",'
     '"country":"ZW","priority":"HIGH"}', "2026-11-25", ""),
    ("STG-0009", "Organizations", "ORG-0013", "DEMO_ORG", "STAFF_ONLY",
     "TRUE",
     '{"name":"Zimfest Live (UK) Ltd","city":"London","country":"GB",'
     '"priority":"MEDIUM"}', "2026-11-25", ""),
    ("STG-0010", "Editions", "EDT-0001", "REFERENCE_EDITION", "STAFF_ONLY",
     "TRUE",
     '{"title":"Shoko Festival 2024","event_id":"EVT-0004",'
     '"date_local":"2024-09-27","status":"HISTORICAL"}', "2026-11-25",
     "Historical reference only; never rendered as upcoming or saleable."),
]

# ---------------------------------------------------------------------------
# Tab 11: OCR intake — 10 rows (9 unique + 1 exact duplicate pair share)
# an EXTRACTION QUEUE: queued/failed only, never processed posters
# ---------------------------------------------------------------------------
OCR_COLS = [
    "external_id", "artifact_filename", "artifact_type", "event_ref",
    "source_id", "queue_status", "queued_at", "extraction_error",
    "confidence", "notes",
]
_OCR_0009 = ("OCR-0009", "poster_psl_fixture.png", "POSTER", "EVT-0104",
             "SRC-0010", "QUEUED", "2026-11-16", "", "LOW",
             "Extraction queue item; no extracted content trusted until staff review.")
OCR_ROWS = [
    ("OCR-0001", "poster_vfc2026.png", "POSTER", "EVT-0030", "SRC-0006",
     "QUEUED", "2026-11-12", "", "LOW",
     "Queue semantics: queued ≠ processed (directive §7.5)."),
    ("OCR-0002", "flyer_shoko2025.jpg", "FLYER", "EVT-0004", "SRC-0002",
     "QUEUED", "2026-11-12", "", "LOW", ""),
    ("OCR-0003", "poster_jacaranda2025.jpg", "POSTER", "EVT-0014",
     "SRC-0005", "QUEUED", "2026-11-13", "", "LOW", ""),
    ("OCR-0004", "brochure_zitf2026.pdf", "BROCHURE", "EVT-0011",
     "SRC-0004", "QUEUED", "2026-11-13", "", "LOW", ""),
    ("OCR-0005", "flyer_unplugged.jpg", "FLYER", "EVT-0001", "SRC-0001",
     "QUEUED", "2026-11-14", "", "LOW", ""),
    ("OCR-0006", "poster_zimfestuk.png", "POSTER", "EVT-0138", "SRC-0012",
     "QUEUED", "2026-11-14", "", "LOW", "Diaspora poster; queue only."),
    ("OCR-0007", "poster_zaa_au.jpg", "POSTER", "EVT-0141", "SRC-0008",
     "QUEUED", "2026-11-15", "", "LOW", ""),
    ("OCR-0008", "flyer_kadoma.jpg", "FLYER", "EVT-0003", "SRC-0007",
     "FAILED", "2026-11-15",
     "OCR engine returned no text: source image below minimum resolution",
     "NONE", "Failed extraction; retry or re-source required."),
    # Exact duplicate row (edge case): same external_id, identical content —
    # collapses to one on ingest (DUPLICATE_ROW per contract §2.3).
    _OCR_0009,
    _OCR_0009,
]

# ---------------------------------------------------------------------------
# Tab 12: Sources — 12 rows
# ---------------------------------------------------------------------------
SOURCE_COLS = [
    "external_id", "source_name", "source_type", "url", "publisher",
    "accessed_at", "reliability", "rights_note", "notes",
]
SOURCE_ROWS = [
    ("SRC-0001", "Unplugged Zimbabwe official site", "OFFICIAL_SITE",
     FIXTURE_URL_BASE + "/unplugged-zimbabwe", "Unplugged Zimbabwe Live "
     "(fixture)", "2026-11-10", "HIGH",
     "No artwork reuse without a separate rights record.", ""),
    ("SRC-0002", "Shoko Festival official site", "OFFICIAL_SITE",
     FIXTURE_URL_BASE + "/shoko", "Shoko Festival Trust (fixture)",
     "2026-11-10", "HIGH", "Facts citable; images restricted.", ""),
    ("SRC-0003", "Zimbabwe Agricultural Society official site",
     "OFFICIAL_SITE", FIXTURE_URL_BASE + "/zas",
     "Zimbabwe Agricultural Society (fixture)", "2026-11-11", "HIGH",
     "No artwork reuse without rights record.", ""),
    ("SRC-0004", "ZITF Company official site", "OFFICIAL_SITE",
     FIXTURE_URL_BASE + "/zitf", "ZITF Company (fixture)", "2026-11-11",
     "HIGH", "", ""),
    ("SRC-0005", "Jacaranda Music Festival official channels", "OFFICIAL_SITE",
     FIXTURE_URL_BASE + "/jacaranda", "Jacaranda Culture & Music Trust "
     "(fixture)", "2026-11-12", "MEDIUM",
     "Social-channel announcements; verify before fact-class.", ""),
    ("SRC-0006", "Victoria Falls Carnival official site", "OFFICIAL_SITE",
     FIXTURE_URL_BASE + "/vfc", "Victoria Falls Carnival (Pvt) Ltd "
     "(fixture)", "2026-11-12", "HIGH", "", ""),
    ("SRC-0007", "Arts & culture weekly (fixture)", "NEWS",
     FIXTURE_URL_BASE + "/arts-weekly", "Fixture News Media", "2026-11-13",
     "MEDIUM", "News content: facts citable; images restricted.",
     "Secondary news source used for single-source observations."),
    ("SRC-0008", "Public social media pages (fixture)", "SOCIAL",
     FIXTURE_URL_BASE + "/social", "Various (fixture)", "2026-11-13", "LOW",
     "Social posts are observations only.",
     "Low reliability; never sufficient for VERIFIED_FACT."),
    ("SRC-0009", "Open company directory (fixture)", "PUBLIC_DIRECTORY",
     FIXTURE_URL_BASE + "/directory", "Fixture Directory", "2026-11-14",
     "MEDIUM", "",
     "Used for the ORG-0004 alias observation."),
    ("SRC-0010", "ZIFA / Premier Soccer League official", "OFFICIAL_SITE",
     FIXTURE_URL_BASE + "/psl", "ZIFA / PSL (fixture)", "2026-11-15", "HIGH",
     "", "Fixture lists are authoritative for league scheduling."),
    ("SRC-0011", "Zimbabwe Cricket official site", "OFFICIAL_SITE",
     FIXTURE_URL_BASE + "/zim-cricket", "Zimbabwe Cricket (fixture)",
     "2026-11-15", "HIGH", "", ""),
    ("SRC-0012", "Zimfest Live / ZAA official sites", "OFFICIAL_SITE",
     FIXTURE_URL_BASE + "/diaspora-official",
     "Zimfest Live (UK) Ltd; ZAA Group (fixture)", "2026-11-16", "MEDIUM",
     "Diaspora sites; research-only evidence.", ""),
]

# ---------------------------------------------------------------------------
# Tab 13: Research queue — 8 rows
# ---------------------------------------------------------------------------
RESEARCH_COLS = [
    "external_id", "topic", "target_ref", "priority", "status", "opened_at",
    "blocked_reason", "owner", "notes",
]
RESEARCH_ROWS = [
    ("RSQ-0001", "Confirm Shoko Festival 2027 dates and venue", "EVT-0004",
     "MEDIUM", "OPEN", "2026-11-20", "", "staff.b (fixture)", ""),
    ("RSQ-0002",
     "Resolve alias: Shoko Festival Trust vs Shoko Festival (Pvt) Ltd",
     "ORG-0004", "HIGH", "OPEN", "2026-11-20", "", "staff.b (fixture)",
     "Reviewer merge decision; never auto-merged."),
    ("RSQ-0003", "Link organizer for Sanganai/Hlanganani (ZTA)", "EVT-0165",
     "MEDIUM", "OPEN", "2026-11-20", "", "staff.b (fixture)", ""),
    ("RSQ-0004", "Obtain date and venue for Mega Doek & Slay", "EVT-0002",
     "HIGH", "OPEN", "2026-11-20", "", "staff.b (fixture)",
     "Blocks demo candidate DEM-0006 (INCOMPLETE)."),
    ("RSQ-0005", "Verify Victoria Falls Carnival venue capacity (conflicting "
     "figures)", "VEN-0002", "LOW", "IN_PROGRESS", "2026-11-21", "",
     "staff.b (fixture)", ""),
    ("RSQ-0006", "Obtain artwork rights decision for "
     "Sanganai/Hlanganani", "EVT-0165", "MEDIUM", "BLOCKED", "2026-11-21",
     "Rights owner unresponsive; no recorded rights", "staff.b (fixture)",
     "BLOCKED requires a reason (contract §4.13)."),
    ("RSQ-0007", "Confirm 2027 PSL fixture schedule authority", "EVT-0104",
     "MEDIUM", "OPEN", "2026-11-22", "", "staff.b (fixture)", ""),
    ("RSQ-0008", "Triage OCR intake backlog (posters queued/failed)",
     "OCR intake (tab)", "MEDIUM", "OPEN", "2026-11-22", "",
     "staff.b (fixture)",
     "Includes the exact duplicate pair and the failed extraction."),
]

# ---------------------------------------------------------------------------
# Tab 14: Repo mapping — 15 rows (one per tab)
# ---------------------------------------------------------------------------
REPO_COLS = [
    "workbook_tab", "target_entity", "proposed_table", "proposed_api_route",
    "owner_agent", "notes",
]
REPO_ROWS = [
    ("Read me", "Import-run metadata", "catalog_import_run (metadata)",
     "GET /api/admin/catalog-imports/:id", "Agent D",
     "Documentation only; never a domain row."),
    ("Master events", "Event series/brand/league", "catalog_event_series",
     "POST /api/admin/catalog-imports/:id/reconcile", "Agent B/D",
     "Series-level only; editions carry dates."),
    ("Organizations", "Organization/prospect", "catalog_org",
     "POST /api/admin/catalog-imports/:id/reconcile", "Agent B/D",
     "Alias links via reviewer decision."),
    ("Editions", "Dated edition/fixture", "catalog_edition",
     "POST /api/admin/catalog-imports/:id/reconcile", "Agent B/D",
     "Original local date+time; UTC derived only when determined."),
    ("Pricing", "Price observation", "catalog_price_observation",
     "POST /api/admin/catalog-imports/:id/reconcile", "Agent B/D",
     "Source-observed only; never inventory or tiers."),
    ("Venues", "Venue", "catalog_venue",
     "POST /api/admin/catalog-imports/:id/reconcile", "Agent B/D", ""),
    ("Contacts", "Contact observation", "catalog_contact_observation",
     "POST /api/admin/catalog-imports/:id/reconcile", "Agent B/D",
     "Public-domain published channels only."),
    ("Outreach", "Outreach activity", "catalog_outreach_activity",
     "GET /api/admin/catalog-imports/:id/rows", "Agent D/E",
     "Uncontacted is the workbook truth; no implied contact."),
    ("Demo catalogue", "Demo candidate", "catalog_demo_candidate",
     "POST /api/admin/catalog-imports/:id/accept", "Agent D/G",
     "All candidates classified per contract §3.7."),
    ("Engine staging", "Staging item", "catalog_staging_item",
     "POST /api/admin/catalog-imports/:id/accept", "Agent C/D",
     "commerce_blocked=TRUE enforced at schema level."),
    ("OCR intake", "OCR queue item", "catalog_ocr_queue_item",
     "GET /api/admin/catalog-imports/:id/rows", "Agent B/D",
     "Extraction queue, not processed posters (§7.5)."),
    ("Sources", "Source reference", "catalog_source",
     "POST /api/admin/catalog-imports/:id/reconcile", "Agent B/D", ""),
    ("Research queue", "Research task", "catalog_research_task",
     "GET /api/admin/catalog-imports/:id/rows", "Agent B/E", ""),
    ("Repo mapping", "Ingestion metadata (this mapping)", "(documentation)",
     "(documentation)", "Agent A",
     "Cross-checked against data contract §4; drift reported."),
    ("Dictionary", "Validation vocabulary", "(reference enums)",
     "(reference enums)", "Agent B",
     "Enum drift against the contract is a warning."),
]

# ---------------------------------------------------------------------------
# Tab 15: Dictionary — 20 enum/rule definitions
# ---------------------------------------------------------------------------
DICT_COLS = ["term", "allowed_values", "definition", "notes"]
DICT_ROWS = [
    ("sector", "music|festival|sports|exhibition|awards|gala",
     "Event/organization sector classification.",
     "Maps to existing taxonomy only after authorization; never replaces it."),
    ("entity_type", "SERIES|BRAND|LEAGUE",
     "Master-events record granularity.",
     "League/festival brands are series-level, never single saleable events."),
    ("market_scope", "OPERATIONAL_MARKET|RESEARCH_ONLY",
     "Commercial scope of an event market.",
     "UNSUPPORTED countries are quarantined rather than scoped."),
    ("allowed_country_matrix",
     "ZW,ZA=OPERATIONAL_MARKET; GB,AU,AE,US=RESEARCH_ONLY; else=UNSUPPORTED",
     "Binding market matrix (R1 + §7.4).", "Mismatches quarantine as "
     "UNSUPPORTED_MARKET_COUNTRY or MARKET_SCOPE_MISMATCH."),
    ("date_status", "DATED|RECURRING|UNDATED_FUTURE|MISSING",
     "Master-events date observability.",
     "MISSING on a row implying a dated event warns MISSING_DATE."),
    ("date_precision", "DAY|MONTH|YEAR",
     "Precision of an observed date.",
     "Year-only cells are AMBIGUOUS_DATE; UTC not derivable."),
    ("edition_status", "HISTORICAL|CONFIRMED|PROVISIONAL|UNCONFIRMED",
     "Scheduling state of a dated edition.",
     "Past-dated rows are HISTORICAL regardless of source wording."),
    ("evidence_class", "VERIFIED_FACT|OBSERVATION|LEGACY_OBSERVATION",
     "Eligibility classification of a fact row.",
     "Official first-party OR 2+ independent sources = VERIFIED_FACT."),
    ("inference_forbidden",
     "start_time|end_date|capacity|price|tiers|inventory|on_sale|sold_out|"
     "promoted|rights|contacts|partnerships|venue_assignment",
     "Fields the engine may NEVER synthesize.",
     "Absence must surface as unknown in the UI (scenario 9)."),
    ("observation_type", "SOURCE_OBSERVED|AUTHORIZED_OFFER",
     "Price provenance class.",
     "Workbook pricing is SOURCE_OBSERVED until a recorded authorization exists."),
    ("currency_rule", "ISO-4217 alpha-3 + integer minor units",
     "Money representation.",
     "Exponent looked up per currency (USD/ZAR/GBP/AUD/AED=2); 'ZWL99' is invalid."),
    ("timezone_rule", "IANA tz-database zone names",
     "Timezone representation.",
     "Validated against the tz database; never defaulted; UTC only derived."),
    ("demo_status",
     "READY|INCOMPLETE|RIGHTS_RESTRICTED|HISTORICAL_ONLY|UNSUPPORTED_MARKET|DEFERRED",
     "Demo-candidate classification (all candidates must be classified).",
     "Computed from data + reviewer confirmation (contract §3.7)."),
    ("outreach_status", "UNCONTACTED|CONTACTED|RESPONDED|BOUNCED",
     "Outreach pipeline state.",
     "CONTACTED requires last_attempt_date; uncontacted is the default truth."),
    ("contact_evidence", "PUBLISHED_OFFICIAL|PUBLIC_DIRECTORY",
     "Contact channel provenance.",
     "Public-domain office channels only; no personal data."),
    ("ocr_queue_status", "QUEUED|FAILED|EXTRACTED_PENDING_REVIEW",
     "OCR intake queue state.",
     "Extraction queue semantics: extracted text is untrusted until staff review."),
    ("source_type",
     "OFFICIAL_SITE|NEWS|SOCIAL|PUBLIC_DIRECTORY|PRIMARY_EMAIL|ARCHIVE",
     "Kind of evidence source.", "Reliability HIGH/MEDIUM/LOW is separate."),
    ("research_status", "OPEN|IN_PROGRESS|BLOCKED|DONE",
     "Research-queue task state.", "BLOCKED requires blocked_reason."),
    ("dedup_key", "source_system + external_id + sha256(content_hash)",
     "Duplicate detection and idempotency key.",
     "Exact dups collapse; ID collisions quarantine; aliases need review."),
    ("formula_injection_prefixes", "= + - @",
     "Leading characters that mark a cell untrusted.",
     "Neutralized with a leading apostrophe on every export; never evaluated."),
]

# ---------------------------------------------------------------------------
# Assembly
# ---------------------------------------------------------------------------
TABS = [
    ("Read me", READ_ME_COLS, READ_ME_ROWS),
    ("Master events", MASTER_COLS, MASTER_ROWS),
    ("Organizations", ORG_COLS, ORG_ROWS),
    ("Editions", EDITION_COLS, EDITION_ROWS),
    ("Pricing", PRICING_COLS, PRICING_ROWS),
    ("Venues", VENUE_COLS, VENUE_ROWS),
    ("Contacts", CONTACT_COLS, CONTACT_ROWS),
    ("Outreach", OUTREACH_COLS, OUTREACH_ROWS),
    ("Demo catalogue", DEMO_COLS, DEMO_ROWS),
    ("Engine staging", STAGING_COLS, STAGING_ROWS),
    ("OCR intake", OCR_COLS, OCR_ROWS),
    ("Sources", SOURCE_COLS, SOURCE_ROWS),
    ("Research queue", RESEARCH_COLS, RESEARCH_ROWS),
    ("Repo mapping", REPO_COLS, REPO_ROWS),
    ("Dictionary", DICT_COLS, DICT_ROWS),
]

INJECTION_PREFIXES = ("=", "+", "-", "@")


def check_shapes() -> None:
    """Self-check: every row matches its tab's column count."""
    problems = []
    for tab, cols, rows in TABS:
        for i, row in enumerate(rows, start=2):
            if len(row) != len(cols):
                problems.append(
                    f"{tab} row {i}: {len(row)} values for {len(cols)} columns"
                )
    if problems:
        raise SystemExit("SHAPE ERROR:\n  " + "\n  ".join(problems))


def neutralize(value: str) -> str:
    """Contract §3.5: prefix untrusted leading characters with an apostrophe."""
    if value.startswith(INJECTION_PREFIXES):
        return "'" + value
    return value


def to_cell_text(value) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    return str(value)


def write_xlsx(path: str) -> None:
    wb = Workbook()
    wb.remove(wb.active)
    header_font = Font(bold=True, color="FFFFFF")
    header_fill = PatternFill("solid", fgColor="1F2937")
    for tab, cols, rows in TABS:
        ws = wb.create_sheet(title=tab)
        ws.append(cols)
        for cell in ws[1]:
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = Alignment(vertical="center")
        for row in rows:
            ws.append(list(row))
        ws.freeze_panes = "A2"
        widths = {}
        for row in [cols] + [list(r) for r in rows]:
            for idx, value in enumerate(row):
                text = to_cell_text(value)
                widths[idx] = min(max(widths.get(idx, 0), len(text)), 58)
        for idx, width in widths.items():
            ws.column_dimensions[get_column_letter(idx + 1)].width = width + 2
    wb.save(path)


def union_columns() -> list:
    seen, ordered = set(), []
    for _, cols, _ in TABS:
        for col in cols:
            if col not in seen:
                seen.add(col)
                ordered.append(col)
    return ordered


def write_csv(path: str) -> None:
    union = union_columns()
    with open(path, "w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["tab"] + union)
        for tab, cols, rows in TABS:
            for row in rows:
                mapping = dict(zip(cols, row))
                record = [neutralize(to_cell_text(mapping.get(col, "")))
                          for col in union]
                writer.writerow([tab] + record)


def main() -> None:
    check_shapes()
    write_xlsx(XLSX_PATH)
    write_csv(CSV_PATH)

    total = sum(len(rows) for _, _, rows in TABS)
    entity_tabs = 0
    entity_rows = 0
    print("DIRECTIVE-DERIVED DEMONSTRATION FIXTURE — NOT THE WORKBOOK SNAPSHOT")
    print(f"generated_at: {GENERATED_AT}")
    print()
    print(f"{'Tab':<18} {'Columns':>8} {'Rows':>6}")
    print("-" * 36)
    for tab, cols, rows in TABS:
        print(f"{tab:<18} {len(cols):>8} {len(rows):>6}")
        if tab not in ("Read me", "Repo mapping", "Dictionary"):
            entity_tabs += 1
            entity_rows += len(rows)
    print("-" * 36)
    print(f"{'TOTAL':<18} {'':>8} {total:>6}")
    print()
    print(f"entity data tabs:       {entity_tabs}")
    print(f"entity data rows:       {entity_rows}")
    print(f"documentation rows:     {total - entity_rows}")
    print()
    print(f"wrote: {XLSX_PATH}")
    print(f"wrote: {CSV_PATH}")
    print("csv notes: leading 'tab' column; union column set; "
          "formula-injection cells neutralized with a leading apostrophe")


if __name__ == "__main__":
    main()
