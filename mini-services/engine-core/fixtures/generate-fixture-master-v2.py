#!/usr/bin/env python3
"""MASTER_V2 profile fixture generator (CI-hermetic).

Produces a workbook with the REAL master workbook's tab names, column names
and value vocabularies — but entirely SYNTHETIC content (fixture.example
URLs, example emails, invented names). It exists so CI can prove the
intake-profiles adapter (the real-workbook mapping layer) without ever
committing the Owner's private workbook.

Re-runs are byte-deterministic (fixed content, no clock, no randomness).

Vocabulary strings (date statuses, market gates, priorities, lead statuses,
queue statuses) are the real workbook's ENUMERATED values — public schema,
not data.
"""
from openpyxl import Workbook

OUT = "fixtures/catalog-fixture-master-v2.xlsx"

wb = Workbook()

# ---------------------------------------------------------------- Read me
ws = wb.active
ws.title = "Read me"
ws.append(["TicketHive master prospect catalogue v2 (MASTER_V2 profile fixture)", "Value / action"])
for k, v in [
    ("As of", "2026-11-27"),
    ("Observed event / portfolio rows", 8),
    ("Organization leads", 6),
    ("Date-specific edition rows", 6),
    ("Demo candidates", 4),
    ("Venue strings", 4),
    ("Price observations", 4),
    ("Public contact records", 3),
    ("Source records", 4),
    ("No live publishing", "Every row is research only. Demo names are illustrative and unaffiliated."),
    ("Markets", "Engine supports ZW ZA; diaspora rows are research-only market extensions."),
]:
    ws.append([k, v])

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
    "outreach_status", "owner", "next_action", "follow_up_date",
    "event_website", "facebook_url", "instagram_url", "whatsapp_business",
    "verified_capacity", "attendance_observed", "next_edition_plan",
    "artwork_rights", "poster_url", "last_contacted", "authorization_ref",
])
ME = [
    ("EVT-0001", "Fixture Festival Harare", "ORG-0001", "festival", "Harare", "ZW", "VEN-0001", "Fixture Grounds",
     "2027-06-12", "2027-06-14", "Upcoming listing", "USD", "15.0", "70.0", "F1", "https://fixture.example/fest",
     "Official web inspected", "P1", "Supported country; confirm rails", "Yes"),
    ("EVT-0002", "Fixture Jazz Series", "ORG-0002", "music", "Bulawayo", "ZW", "VEN-0002", "Fixture Hall",
     "2026-10-10", "", "Past date listed", "USD", "10.0", "20.0", "F2", "https://fixture.example/jazz",
     "Web inspected; aggregator", "P2", "Supported country; confirm rails", "No"),
    ("EVT-0003", "Fixture Diaspora Night", "ORG-0003", "music", "London", "GB", "VEN-0003", "Fixture Arena UK",
     "", "", "Date unconfirmed", "", "", "", "F3", "Uploaded PDF pp. 1-2",
     "Report-derived official link", "P3", "Research only — market extension", "No"),
    ("EVT-0004", "Fixture Closed Expo", "ORG-0004", "exhibition", "Harare", "ZW", "VEN-0001", "Fixture Grounds",
     "", "", "Historical closed", "", "", "", "F4", "https://fixture.example/expo",
     "Web inspected directory; contacts may be stale", "P3", "Supported country; confirm rails", "No"),
    ("EVT-0005", "Fixture Gospel Gathering", "ORG-0005", "gospel", "Harare", "ZW", "VEN-0004", "Fixture Tabernacle",
     "2027-08-24", "", "Upcoming listing", "USD", "5.0", "15.0", "F1", "https://fixture.example/gospel",
     "Official web inspected", "P2", "Supported country; confirm rails", "Yes"),
    ("EVT-0006", "Fixture Cricket T20", "ORG-0006", "sports", "Harare", "ZW", "VEN-0001", "Fixture Grounds",
     "2027-09-02", "2027-09-05", "Upcoming listing", "USD", "3.0", "12.0", "F4", "https://fixture.example/t20",
     "Web inspected; ticket seller", "P2", "Supported country; confirm rails", "Yes"),
    ("EVT-0007", "Fixture Comedy Night", "ORG-0002", "comedy", "Bulawayo", "ZW", "VEN-0002", "Fixture Hall",
     "", "", "Date unconfirmed", "", "", "", "F2", "https://fixture.example/comedy",
     "Web inspected news", "P3", "Supported country; confirm rails", "No"),
    ("EVT-0008", "Fixture Theatre Run", "ORG-0001", "theatre", "Harare", "ZW", "VEN-0002", "Fixture Hall",
     "2026-12-01", "2026-12-03", "Current listing", "ZAR", "20.0", "50.0", "F1", "https://fixture.example/theatre",
     "Official entry page inspected", "P2", "Supported country; confirm rails", "No"),
]
for (eid, name, org, cat, city, country, vid, venue, start, end, dst, cur, mn, mx, src, surl, ev, prio, gate, demo) in ME:
    ws.append([eid, name, org, name.split()[1] + " Promotions", cat.title(), cat, city, country, vid, venue,
               start, end, dst, "Annual" if eid in ("EVT-0001", "EVT-0005") else "", "Ticketed", cur, mn, mx,
               "Fixture incumbent", src, surl, ev, "2026-11-27", prio, "Owner", "Pitch the fixture",
               gate, "Fixture research note", demo, "Research only", "Uncontacted", "research",
               "verify dates", "", surl, "", "", "", "", "", "unknown", "", "", ""])

# ---------------------------------------------------------------- Organizations
ws = wb.create_sheet("Organizations")
ws.append([
    "org_id", "organization", "sector", "base_city_hint", "country_iso2",
    "official_contact_url", "public_email", "public_phone", "public_named_contact",
    "role_of_named_contact", "suggested_decision_role", "lead_status", "priority",
    "linked_event_count", "source_url", "evidence_level", "notes",
    "legal_entity_name", "director", "management", "website", "facebook",
    "instagram", "whatsapp", "crm_owner", "last_contact", "next_action", "authorization_ref",
])
ORGS = [
    ("ORG-0001", "Fixture Promotions", "Music", "Harare", "ZW", "Uncontacted", "P1"),
    ("ORG-0002", "Fixture Arts Trust", "Arts", "Bulawayo", "ZW", "Discovery only", "P2"),
    ("ORG-0003", "Fixture Diaspora Collective", "Culture", "London", "GB", "Uncontacted", "P3"),
    ("ORG-0004", "Fixture Expo Board", "Expo", "Harare", "ZW", "Historical closed", "P3"),
    ("ORG-0005", "Fixture Ministries", "Church", "Harare", "ZW", "Discovery only", "P2"),
    ("ORG-0006", "Fixture Cricket Union", "Cricket", "Harare", "ZW", "Uncontacted", "P2"),
]
for (oid, name, sector, city, country, lead, prio) in ORGS:
    ws.append([oid, name, sector, city, country, f"https://fixture.example/{oid.lower()}",
               f"info@{oid.lower()}.example", "+263 00 000 0000", "", "", "Owner",
               lead, prio, 1, f"https://fixture.example/{oid.lower()}",
               "Official web inspected", "Fixture org note", name + " (Pvt) Ltd", "", "",
               f"https://{oid.lower()}.example", "", "", "", "research", "", "verify", ""])

# ---------------------------------------------------------------- Editions
ws = wb.create_sheet("Editions")
ws.append([
    "edition_id", "event_id", "event_name", "venue_id", "venue", "city", "country",
    "start_date_iso", "end_date_iso", "start_time", "timezone", "date_status",
    "admission", "currency", "source_url", "authorization", "notes",
])
EDS = [
    ("ED-0001", "EVT-0001", "Fixture Festival Harare", "VEN-0001", "Fixture Grounds", "Harare", "ZW",
     "2027-06-12", "2027-06-14", "14:00", "Africa/Harare", "Upcoming listing", "Paid", "USD"),
    ("ED-0002", "EVT-0002", "Fixture Jazz Series", "VEN-0002", "Fixture Hall", "Bulawayo", "ZW",
     "2026-10-10", "", "19:00", "Africa/Harare", "Past date listed", "Paid", "USD"),
    ("ED-0003", "EVT-0005", "Fixture Gospel Gathering", "VEN-0004", "Fixture Tabernacle", "Harare", "ZW",
     "2027-08-24", "", "17:00", "Africa/Harare", "Upcoming listing", "Paid", "USD"),
    ("ED-0004", "EVT-0006", "Fixture Cricket T20", "VEN-0001", "Fixture Grounds", "Harare", "ZW",
     "2027-09-02", "2027-09-05", "", "Africa/Harare", "Upcoming listing", "Paid", "USD"),
    ("ED-0005", "EVT-0008", "Fixture Theatre Run", "VEN-0002", "Fixture Hall", "Harare", "ZW",
     "2026-12-01", "2026-12-03", "18:30", "Africa/Harare", "Current listing", "Paid", "ZAR"),
    ("ED-0006", "EVT-0001", "Fixture Festival Harare", "VEN-0001", "Fixture Grounds", "Harare", "ZW",
     "2026-06-12", "2026-06-14", "14:00", "Africa/Harare", "Past date listed", "Paid", "USD"),
]
for (edid, eid, name, vid, venue, city, country, sd, ed, st, tz, dst, adm, cur) in EDS:
    ws.append([edid, eid, name, vid, venue, city, country, sd, ed, st, tz, dst, adm, cur,
               f"https://fixture.example/{eid.lower()}", "", "Fixture edition note"])

# ---------------------------------------------------------------- Pricing
ws = wb.create_sheet("Pricing")
ws.append([
    "price_id", "event_id", "edition_id", "event", "observation_or_tier",
    "currency", "min_or_face", "max_or_face", "edition_date", "fees",
    "source_url", "status",
])
PRS = [
    ("PR-0001", "EVT-0001", "ED-0001", "Fixture Festival Harare", "Range", "USD", "15.0", "70.0", "2027-06-12", "", "https://fixture.example/p1", "Not current quote; verify currency/fees/availability"),
    ("PR-0002", "EVT-0002", "ED-0002", "Fixture Jazz Series", "General", "USD", "10.0", "20.0", "2026-10-10", "", "https://fixture.example/p2", "Report-derived observed tier, not a live offer"),
    ("PR-0003", "EVT-0005", "ED-0003", "Fixture Gospel Gathering", "Range", "USD", "5.0", "15.0", "2027-08-24", "", "https://fixture.example/p3", "Not current quote; verify currency/fees/availability"),
    # blank currency + decimal amounts → UNPARSEABLE_AMOUNT quarantine (honest edge case)
    ("PR-0004", "EVT-0006", "ED-0004", "Fixture Cricket T20", "Gate", "", "3.0", "12.0", "2027-09-02", "", "https://fixture.example/p4", "Report-derived observed tier, not a live offer"),
]
for row in PRS:
    ws.append(list(row))

# ---------------------------------------------------------------- Venues
ws = wb.create_sheet("Venues")
ws.append(["venue_id", "venue_name", "city_hint", "country", "address", "capacity", "operator", "source_url", "review_notes"])
for row in [
    ("VEN-0001", "Fixture Grounds", "Harare", "ZW", "1 Fixture Road", "12000", "Fixture Board", "https://fixture.example/venues/1", "verify capacity"),
    ("VEN-0002", "Fixture Hall", "Bulawayo", "ZW", "2 Fixture Avenue", "800", "", "https://fixture.example/venues/2", ""),
    ("VEN-0003", "Fixture Arena UK", "London", "GB", "3 Fixture Street", "2000", "", "https://fixture.example/venues/3", "diaspora venue"),
    ("VEN-0004", "Fixture Tabernacle", "Harare", "ZW", "4 Fixture Close", "3000", "Fixture Ministries", "https://fixture.example/venues/4", ""),
]:
    ws.append(list(row))

# ---------------------------------------------------------------- Contacts (keyless)
ws = wb.create_sheet("Contacts")
ws.append(["org_id", "organization", "named_contact", "role", "public_email", "public_phone", "source_url", "review"])
for row in [
    ("ORG-0001", "Fixture Promotions", "Tariro Fixture", "bookings", "info@fixturepromotions.example", "+263 00 000 0001", "https://fixture.example/contact/1", ""),
    ("ORG-0002", "Fixture Arts Trust", "", "office", "info@fixturearts.example", "", "https://fixture.example/contact/2", "office channel only"),
    ("ORG-0006", "Fixture Cricket Union", "Sibo Fixture", "secretary", "secretary@fixturecricket.example", "+263 00 000 0006", "https://fixture.example/contact/3", ""),
]:
    ws.append(list(row))

# ---------------------------------------------------------------- Outreach (keyless)
ws = wb.create_sheet("Outreach")
ws.append([
    "org_id", "organization", "sector", "country", "priority", "status", "target_role",
    "proposed_angle", "public_email", "public_phone", "source_url", "owner",
    "first_contact_date", "follow_up_date", "meeting_date", "commercial_terms", "relationship_note",
])
for (oid, name, sector, country, prio, status) in [
    ("ORG-0001", "Fixture Promotions", "Music", "ZW", "P1", "Uncontacted"),
    ("ORG-0002", "Fixture Arts Trust", "Arts", "ZW", "P2", "Discovery only"),
    ("ORG-0003", "Fixture Diaspora Collective", "Culture", "GB", "P3", "Uncontacted"),
    ("ORG-0004", "Fixture Expo Board", "Expo", "ZW", "P3", "Historical closed"),
    ("ORG-0005", "Fixture Ministries", "Church", "ZW", "P2", "Discovery only"),
    ("ORG-0006", "Fixture Cricket Union", "Cricket", "ZW", "P2", "Uncontacted"),
]:
    ws.append([oid, name, sector, country, prio, status, "Owner", "Fixture angle",
               "", "", f"https://fixture.example/{oid.lower()}", "research",
               "", "", "", "", "Fixture relationship note"])

# ---------------------------------------------------------------- Demo catalogue
ws = wb.create_sheet("Demo catalogue")
ws.append([
    "event_id", "title", "org_id", "organizer_reference", "category_candidate", "city",
    "country", "venue_reference", "observed_date", "date_status", "currency",
    "historic_min", "historic_max", "slug_candidate", "generic_art_candidate",
    "label", "market_gate", "checkout", "publish_gate", "source",
])
DEMOS = [
    ("EVT-0001", "Fixture Festival Harare", "ORG-0001", "Fixture Promotions", "festival", "Harare", "ZW",
     "Fixture Grounds", "2027-06-12", "Upcoming listing", "USD", "15", "70",
     "fixture-festival-harare", "festivals", "Illustrative only — unaffiliated", "Supported country; confirm rails", "Disabled"),
    ("EVT-0005", "Fixture Gospel Gathering", "ORG-0005", "Fixture Ministries", "festival", "Harare", "ZW",
     "Fixture Tabernacle", "2027-08-24", "Upcoming listing", "USD", "5", "15",
     "fixture-gospel-gathering", "festivals", "Illustrative only — unaffiliated", "Supported country; confirm rails", "Disabled"),
    ("EVT-0006", "Fixture Cricket T20", "ORG-0006", "Fixture Cricket Union", "sports", "Harare", "ZW",
     "Fixture Grounds", "2027-09-02", "Upcoming listing", "USD", "3", "12",
     "fixture-cricket-t20", "sports", "Illustrative only — unaffiliated", "Supported country; confirm rails", "Disabled"),
    ("EVT-0003", "Fixture Diaspora Night", "ORG-0003", "Fixture Diaspora Collective", "music", "London", "GB",
     "Fixture Arena UK", "", "Date unconfirmed", "", "", "",
     "fixture-diaspora-night", "music", "Illustrative only — unaffiliated", "Research only — market extension", "Disabled"),
]
for (eid, title, org, orgref, cat, city, country, venue, date, dst, cur, mn, mx, slug, art, label, gate, checkout) in DEMOS:
    ws.append([eid, title, org, orgref, cat, city, country, venue, date, dst, cur, mn, mx,
               slug, art, label, gate, checkout,
               "Requires real organizer authorization; no live publication",
               f"https://fixture.example/demo/{eid.lower()}"])

# ---------------------------------------------------------------- Engine staging
ws = wb.create_sheet("Engine staging")
ws.append([
    "external_event_id", "candidate_id", "slug", "title", "category", "city", "country",
    "market", "venue", "starts_at", "organizer", "cover_approved", "description_approved",
    "currency", "tier_price_minor", "tier_remaining", "state", "missing_required_fields", "source_url",
])
for (eid, slug, title, cat, city, country, venue, missing) in [
    ("EVT-0001", "fixture-festival-harare", "Fixture Festival Harare", "festival", "Harare", "ZW", "Fixture Grounds",
     "Set real ISO timestamp, currency, tier inventory, rights; no organizer authorization yet"),
    ("EVT-0005", "fixture-gospel-gathering", "Fixture Gospel Gathering", "festival", "Harare", "ZW", "Fixture Tabernacle",
     "Set real ISO timestamp, currency, tier inventory, rights; no organizer authorization yet"),
    ("EVT-0006", "fixture-cricket-t20", "Fixture Cricket T20", "sports", "Harare", "ZW", "Fixture Grounds",
     "Set real ISO timestamp, currency, tier inventory, rights; no organizer authorization yet"),
    ("EVT-0003", "fixture-diaspora-night", "Fixture Diaspora Night", "music", "London", "GB", "Fixture Arena UK",
     "Unsupported market extension; no organizer authorization"),
]:
    ws.append([eid, f"demo_evt-{eid.split('-')[1]}", slug, title, cat, city, country, country, venue,
               "", "", "FALSE", "FALSE", "", "", "", "BLOCKED", missing,
               f"https://fixture.example/staging/{eid.lower()}"])

# ---------------------------------------------------------------- Repo mapping
ws = wb.create_sheet("Repo mapping")
ws.append(["Dataset field / capability", "Engine field / path", "Finding / guardrail", "Evidence"])
for row in [
    ("event_id", "event_series.external_id", "Registry handle, never a commerce id", "contract"),
    ("publish_gate", "publication boundary", "Research-only rows never publish", "contract"),
    ("demo_candidate", "demo studio", "Private preview only, commerce blocked", "contract"),
    ("market_gate", "market_scope", "Research extension markets stay RESEARCH_ONLY", "contract"),
]:
    ws.append(list(row))

# ---------------------------------------------------------------- OCR intake
ws = wb.create_sheet("OCR intake")
ws.append([
    "intake_id", "event_id", "poster_url", "source_url", "discovered_on", "asset_rights",
    "raw_text", "extracted_title", "extracted_date", "extracted_time", "extracted_venue",
    "extracted_promoter", "extracted_price", "extracted_currency", "public_contact",
    "confidence", "reviewer", "review_status", "dedup_key", "approved_asset_url", "publish_gate",
])
for i, (iid, eid) in enumerate([("OCR-0001", "EVT-0002"), ("OCR-0002", "EVT-0007"), ("OCR-0003", "")], start=1):
    ws.append([iid, eid, f"https://fixture.example/posters/{iid}.jpg", f"https://fixture.example/ocr/{iid}",
               "2026-11-27", "unknown", "FIXTURE RAW TEXT", "Fixture Extracted Title", "2027-01-0" + str(i),
               "18:00", "Fixture Venue", "Fixture Promoter", "10", "USD", "", "medium",
               "", "Find original flyer", f"dedup-{iid}", "", "Research only"])

# ---------------------------------------------------------------- Sources
ws = wb.create_sheet("Sources")
ws.append(["source_id", "source_name", "url_or_reference", "quality_or_provenance", "reviewed_on"])
for row in [
    ("F1", "Fixture Festivals Site", "https://fixture.example/fest", "Official site; fixture content", "2026-11-27"),
    ("F2", "Fixture Listings", "https://fixture.example/jazz", "Aggregator; fixture content", "2026-11-27"),
    ("F3", "Fixture Report PDF", "Uploaded PDF pp. 1-2", "Report-derived; fixture content", "2026-11-27"),
    ("F4", "Fixture News", "https://fixture.example/news", "News; fixture content", "2026-11-27"),
]:
    ws.append(list(row))

# ---------------------------------------------------------------- Research queue (keyless)
ws = wb.create_sheet("Research queue")
ws.append(["market / place", "segment", "discovery target / action", "verification required", "priority", "status"])
for row in [
    ("Harare", "comedy", "find resident comedy nights", "organizer confirmation", "P2", "Open"),
    ("Bulawayo", "theatre", "map venue calendars", "venue confirmation", "P2", "Open"),
    ("London", "diaspora gospel", "identify choir concerts", "organizer confirmation", "P3", "Open"),
]:
    ws.append(list(row))

# ---------------------------------------------------------------- Dictionary
ws = wb.create_sheet("Dictionary")
ws.append(["field / group", "meaning", "validation / ownership"])
for row in [
    ("date_status", "how the date was observed", "enum: Past/Upcoming/Current/Unconfirmed/Historical closed"),
    ("market_gate", "engine market disposition", "enum: supported-country / research-only"),
    ("priority", "research priority", "P1 anchor / P2 named / P3 discovery"),
    ("demo_candidate", "private demo studio candidate", "yes/no; never public"),
]:
    ws.append(list(row))

wb.save(OUT)
print(f"wrote {OUT}")
