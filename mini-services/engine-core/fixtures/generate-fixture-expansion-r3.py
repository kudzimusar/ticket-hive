#!/usr/bin/env python3
"""MASTER_V2_EXPANDED profile fixture generator (TH-DISCOVERY-RELEVANCE-MAP-01-R3, CI-hermetic).

Produces a workbook with the EXPANDED 2027 workbook's documented tab set —
the original 15 tabs PLUS the eight additional tabs (directive §3.3) — with
entirely SYNTHETIC content. It exists so CI can prove the expanded-profile
adapter, the eight new-tab payloads, stable-ID derivation and idempotent
re-import WITHOUT the Owner's private workbook (which was not delivered to
this work package — the real binary's ingestion is BLOCKED and reported).

Re-runs are byte-deterministic. The row counts mirror the directive §3.1
reconciliation table's proportions at fixture scale (39 talent, 48 show
dates, 72 appearances are the REAL workbook's counts; the fixture carries a
representative subset).
"""
from openpyxl import Workbook

OUT = "fixtures/catalog-fixture-expansion-r3.xlsx"

wb = Workbook()

# ---------------------------------------------------------------- Read me
ws = wb.active
ws.title = "Read me"
ws.append(["TicketHive expanded 2027 catalogue (MASTER_V2_EXPANDED profile fixture)", "Value / action"])
ws.append(["As of", "2026-11-29"])
ws.append(["Profile", "MASTER_V2_EXPANDED — versioned expansion of MASTER_V2 (directive §3.2 rule 1)"])
ws.append(["New tabs", "Talent directory, Show dates research, Talent appearances, Genre expansion, Approach and demos, Research & risk log, EXPANSION GUIDE, Audience evidence"])
ws.append(["No live publishing", "Every row is research only. Fixture names are illustrative and unaffiliated."])

# ---------------------------------------------------------------- Master events
ws = wb.create_sheet("Master events")
ws.append([
    "event_id", "event_name", "org_id", "organizer_or_promoter", "vertical",
    "suggested_engine_category", "city", "country_iso2", "venue_id", "venue",
    "listed_start_iso", "listed_end_iso", "date_status", "recurrence",
    "admission_model", "currency_iso", "observed_min", "observed_max",
    "incumbent_ticketing", "source_id", "source_url", "evidence_level",
    "reviewed_on", "priority", "target_decision_role", "pitch_hypothesis",
    "market_gate", "research_notes", "demo_candidate", "publish_gate",
    "event_website", "poster_url", "artwork_rights",
])
for row in [
    ["EVT-0001", "Fixture Comedy Showcase", "ORG-0001", "Fixture Comedy Promotions", "comedy",
     "comedy", "Harare", "ZW", "VEN-0001", "Fixture Comedy Club", "2027-03-05", "", "Upcoming listing",
     "annual", "Paid", "USD", 10, 25, "", "SRC-FXC", "https://fixture.example/comedy", "official web inspected",
     "2026-11-29", "P1", "Promoter", "annual comedy night", "Supported country; confirm rails",
     "Fixture research note", "Y", "Research only", "https://fixture.example", "", "Not cleared"],
    ["EVT-0002", "Fixture Gospel Night", "ORG-0002", "Fixture Ministries", "gospel",
     "gospel", "Bulawayo", "ZW", "VEN-0002", "Fixture Arena", "2027-04-11", "", "Upcoming listing",
     "one-off", "Paid", "USD", 5, 20, "", "SRC-FXG", "https://fixture.example/gospel", "official web inspected",
     "2026-11-29", "P2", "Church administrator", "ticketed gospel program", "Supported country; confirm rails",
     "Fixture research note", "Y", "Research only", "https://fixture.example/gospel", "", "Not cleared"],
]:
    ws.append(row)

# ---------------------------------------------------------------- Organizations
ws = wb.create_sheet("Organizations")
ws.append([
    "org_id", "organization", "legal_entity_name", "sector", "base_city_hint",
    "country_iso2", "priority", "lead_status", "website", "notes",
])
for row in [
    ["ORG-0001", "Fixture Comedy Promotions", "Fixture Comedy Promotions (Pvt) Ltd", "comedy", "Harare", "ZW", "P1", "Uncontacted", "https://fixture.example", "fixture"],
    ["ORG-0002", "Fixture Ministries", "", "church", "Bulawayo", "ZW", "P2", "Uncontacted", "https://fixture.example/gospel", "fixture"],
]:
    ws.append(row)

# ---------------------------------------------------------------- Editions
ws = wb.create_sheet("Editions")
ws.append([
    "edition_id", "event_id", "start_date_iso", "end_date_iso", "start_time",
    "timezone", "venue_id", "city", "country", "date_status", "notes",
])
ws.append(["ED-0001", "EVT-0001", "2027-03-05", "2027-03-06", "19:00", "Africa/Harare", "VEN-0001", "Harare", "ZW", "Upcoming listing", "fixture edition"])
ws.append(["ED-0002", "EVT-0002", "2026-04-11", "", "18:00", "Africa/Harare", "VEN-0002", "Bulawayo", "ZW", "Past date listed", "fixture historical edition"])

# ---------------------------------------------------------------- Pricing
ws = wb.create_sheet("Pricing")
ws.append(["price_id", "edition_id", "event_id", "observation_or_tier", "currency", "min_or_face", "max_or_face", "edition_date", "status", "notes"])
ws.append(["PR-0001", "ED-0001", "EVT-0001", "GA", "USD", 10, 25, "2027-03-05", "observed", "fixture observation"])

# ---------------------------------------------------------------- Venues
ws = wb.create_sheet("Venues")
ws.append(["venue_id", "venue_name", "city_hint", "country", "capacity", "address", "review_notes"])
ws.append(["VEN-0001", "Fixture Comedy Club", "Harare", "ZW", 350, "1 Fixture Street, Harare", "fixture"])
ws.append(["VEN-0002", "Fixture Arena", "Bulawayo", "ZW", 1200, "2 Fixture Avenue, Bulawayo", "fixture"])

# ---------------------------------------------------------------- Contacts
ws = wb.create_sheet("Contacts")
ws.append(["org_id", "named_contact", "role", "public_email", "public_phone", "review"])
ws.append(["ORG-0001", "Fixture Bookings", "Bookings", "bookings@fixture.example", "", "published official"])

# ---------------------------------------------------------------- Outreach
ws = wb.create_sheet("Outreach")
ws.append(["org_id", "status", "first_contact_date", "next_action", "owner", "relationship_note"])
ws.append(["ORG-0001", "Uncontacted", "", "Prepare approach pack", "", "fixture"])

# ---------------------------------------------------------------- Demo catalogue
ws = wb.create_sheet("Demo catalogue")
ws.append(["event_id", "title", "observed_date", "label", "checkout", "source", "market_gate"])
ws.append(["EVT-0001", "Fixture Comedy Showcase — private demo", "2027-03-05", "rights pending", "blocked", "fixture", "Supported country; confirm rails"])

# ---------------------------------------------------------------- Engine staging
ws = wb.create_sheet("Engine staging")
ws.append(["external_event_id", "state", "starts_at", "missing_required_fields"])
ws.append(["EVT-0001", "BLOCKED", "2027-03-05", "rights,inventory"])

# ---------------------------------------------------------------- OCR intake
ws = wb.create_sheet("OCR intake")
ws.append(["intake_id", "event_id", "poster_url", "source_url", "discovered_on", "asset_rights", "review_status", "dedup_key"])
ws.append(["OCR-0001", "EVT-0001", "", "https://fixture.example/comedy", "2026-11-29", "Not cleared", "Find original flyer", "EVT-0001|2027-03-05|VEN-0001"])

# ---------------------------------------------------------------- Sources
ws = wb.create_sheet("Sources")
ws.append(["source_id", "source_name", "url_or_reference", "reviewed_on", "quality_or_provenance"])
ws.append(["SRC-FXC", "Fixture Comedy site", "https://fixture.example/comedy", "2026-11-29", "fixture only"])
ws.append(["SRC-FXG", "Fixture Gospel site", "https://fixture.example/gospel", "2026-11-29", "fixture only"])

# ---------------------------------------------------------------- Research queue
ws = wb.create_sheet("Research queue")
ws.append(["market / place", "discovery target / action", "priority", "status"])
ws.append(["Harare", "Verify fixture promoter decision-maker", "P1", "Open"])

# ---------------------------------------------------------------- Read me / Dictionary / Repo mapping (doc tabs)
ws = wb.create_sheet("Dictionary")
ws.append(["field / group", "meaning", "validation / ownership"])
ws.append(["fixture_term", "fixture definition", "fixture values"])

ws = wb.create_sheet("Repo mapping")
ws.append(["workbook_tab", "target_entity", "proposed_table", "proposed_api_route", "owner_agent", "notes"])
ws.append(["Talent directory", "TALENT", "catalog_talent", "/api/catalog/talent", "R3", "fixture"])

# ============================ THE EIGHT NEW TABS (directive §3.3) ============

# ---------------------------------------------------------------- Talent directory
ws = wb.create_sheet("Talent directory")
ws.append([
    "talent_id", "name", "talent_kind", "genre", "city", "country_iso2",
    "management_org_id", "website", "source_id", "evidence_level", "research_notes",
])
for row in [
    ["TAL-0001", "Fixture Comedian One", "Comedian", "observational", "Harare", "ZW", "ORG-0001", "https://fixture.example/talent/1", "SRC-FXC", "official web inspected", "fixture talent"],
    ["TAL-0002", "Fixture Gospel Artist", "Gospel artist", "worship", "Bulawayo", "ZW", "ORG-0002", "https://fixture.example/talent/2", "SRC-FXG", "web inspected", "fixture talent"],
    ["TAL-0003", "Fixture Sungura Band", "Sungura", "sungura", "Harare", "ZW", "", "", "SRC-FXC", "web inspected", "unmanaged fixture talent"],
]:
    ws.append(row)

# ---------------------------------------------------------------- Show dates research
ws = wb.create_sheet("Show dates research")
ws.append([
    "show_date_id", "event_id", "talent_id", "date", "status", "venue_hint",
    "city", "country_iso2", "source_url", "evidence_level", "research_notes",
])
for row in [
    ["SDR-0001", "EVT-0001", "TAL-0001", "2027-03-05", "Confirmed", "Fixture Comedy Club", "Harare", "ZW", "https://fixture.example/comedy", "official web inspected", "fixture date"],
    ["SDR-0002", "EVT-0002", "TAL-0002", "2026-04-11", "Historical", "Fixture Arena", "Bulawayo", "ZW", "https://fixture.example/gospel", "web inspected", "fixture historical date"],
    ["SDR-0003", "EVT-0001", "TAL-0001", "2027-06-20", "Tentative", "", "Harare", "ZW", "https://fixture.example/comedy", "web inspected", "fixture tentative date"],
]:
    ws.append(row)

# ---------------------------------------------------------------- Talent appearances
ws = wb.create_sheet("Talent appearances")
ws.append([
    "appearance_id", "talent_id", "event_id", "edition_id", "role", "source_id", "evidence_level", "research_notes",
])
for row in [
    ["TAP-0001", "TAL-0001", "EVT-0001", "ED-0001", "Headliner", "SRC-FXC", "official web inspected", "fixture appearance"],
    ["TAP-0002", "TAL-0002", "EVT-0002", "ED-0002", "Performer", "SRC-FXG", "web inspected", "fixture appearance"],
    ["TAP-0003", "TAL-0003", "EVT-0001", "ED-0001", "Support", "SRC-FXC", "web inspected", "fixture appearance"],
]:
    ws.append(row)

# ---------------------------------------------------------------- Genre expansion
ws = wb.create_sheet("Genre expansion")
ws.append(["genre_id", "proposed_genre", "parent_category", "keywords", "rationale", "status", "source_id"])
for row in [
    ["GEX-0001", "observational comedy", "comedy", "observational,stand-up", "fixture rationale", "Proposed", "SRC-FXC"],
    ["GEX-0002", "gospel worship night", "faith", "worship,praise", "fixture rationale", "Proposed", "SRC-FXG"],
]:
    ws.append(row)

# ---------------------------------------------------------------- Approach and demos
ws = wb.create_sheet("Approach and demos")
ws.append([
    "approach_id", "event_id", "org_id", "talent_id", "title", "priority",
    "market_gate", "assets", "authorization", "source_id", "research_notes",
])
for row in [
    ["APD-0001", "EVT-0001", "ORG-0001", "TAL-0001", "Fixture Comedy Showcase approach", "P1", "Supported country; confirm rails", "poster,logo", "none", "SRC-FXC", "fixture approach"],
    ["APD-0002", "EVT-0002", "ORG-0002", "TAL-0002", "Fixture Gospel Night approach", "P2", "Supported country; confirm rails", "logo", "none", "SRC-FXG", "fixture approach"],
]:
    ws.append(row)

# ---------------------------------------------------------------- Research & risk log
ws = wb.create_sheet("Research & risk log")
ws.append([
    "risk_id", "risk", "subject", "severity", "status", "date", "mitigation", "owner", "notes",
])
for row in [
    ["RRL-0001", "fixture data-quality risk", "EVT-0001", "Medium", "Open", "2026-11-29", "fixture mitigation", "fixture owner", "fixture risk"],
    # the documented legacy blank-cell placeholder token (directive §3.2): the
    # value 95 appears where the source meant an empty cell — preserved
    # verbatim, NEVER converted to a date or contact detail
    ["RRL-0002", "legacy placeholder cell", "EVT-0002", "95", "95", "95", "95", "95", "95"],
]:
    ws.append(row)

# ---------------------------------------------------------------- EXPANSION GUIDE (documentation tab)
ws = wb.create_sheet("EXPANSION GUIDE")
ws.append(["section", "guidance", "notes"])
ws.append(["Purpose", "Fixture expansion guide row — documentation only", "fixture"])
ws.append(["Rule", "Treat this workbook as a versioned expansion of the master catalogue", "directive §3.2"])

# ---------------------------------------------------------------- Audience evidence
ws = wb.create_sheet("Audience evidence")
ws.append([
    "evidence_id", "event_id", "talent_id", "org_id", "kind", "value",
    "unit", "as_of", "source_url", "evidence_level", "research_notes",
])
for row in [
    ["AUE-0001", "EVT-0001", "TAL-0001", "ORG-0001", "attendance_reported", "450", "people", "2026-05-01", "https://fixture.example/comedy", "web inspected", "fixture attendance"],
    ["AUE-0002", "EVT-0002", "TAL-0002", "ORG-0002", "social_following", "12000", "followers", "2026-11-01", "https://fixture.example/gospel", "web inspected", "fixture following"],
]:
    ws.append(row)

wb.save(OUT)
print(f"wrote {OUT}")
