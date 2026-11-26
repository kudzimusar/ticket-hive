=== CAT1 — catalog R2 acceptance battery (2026-11-26) ===
[PASS] N1: catalog overview denied to anonymous — HTTP 403
[PASS] N1: catalog overview denied to fan — HTTP 403
[PASS] N1: catalog overview denied to promoter — HTTP 403
[PASS] N2: import preview denied to staff (admin-only) — HTTP 403
[PASS] N3a: public list has no staged/demo slugs — 114 events
[PASS] N3b: staged edition slug 404 on public detail — HTTP 404
[PASS] N4: order creation rejected for staged slug — HTTP 400
[PASS] N5a: real order created — HTTP 201 ord_edead10daac19044
[PASS] N5b: hold placed — HTTP 201
[PASS] N5c: inventory conservation holds — remaining 1999 < capacity 2000
[PASS] N6: re-import idempotent (preview+accept, zero deltas) — {'crm_organizations': 14, 'event_series': 19, 'event_editions_staged': 18, 'venues_catalog': 12} == {'crm_organizations': 14, 'event_series': 19, 'event_editions_staged': 18, 'venues_catalog': 12}
[PASS] N7: all 190 fixture rows accounted with dispositions — {'LINK': 44, 'ACCEPT': 143, 'DUPLICATE_ROW': 1, 'QUARANTINE': 2}
[PASS] N8: no CRM/catalog leakage in public events payload
[PASS] N9: formula-injection cell neutralized in normalized payload
[PASS] N10: 10 demo candidates classified with verbatim reasons — statuses: ['DEFERRED', 'HISTORICAL_ONLY', 'INCOMPLETE', 'READY', 'RIGHTS_RESTRICTED', 'UNSUPPORTED_MARKET']
[PASS] N11: outreach log allowed for staff — HTTP 201
[PASS] N12: public list == PUBLISHED events (zero delisting, zero extra) — db 114 == list 114

=== SUMMARY: 17/17 PASS ===
