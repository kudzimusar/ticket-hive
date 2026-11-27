#!/usr/bin/env bash
# submissions-battery.sh — TH-CATALOG-INGEST-UX-01 §8 evidence battery.
# Exercises the public submission surface + the reviewer surface against a
# RUNNING stack (engine :3021 direct — the Next proxy path is covered by the
# browser UAT). Every assertion prints PASS/FAIL; exit code non-zero on any
# FAIL. Results are tee'd to platform/ops/reports/assets/submissions-battery-<date>.txt
#
# Covers (ticket §5 + §8):
#   A. template download is a real xlsx
#   B. lifecycle: draft → verify → submit → UNDER_REVIEW
#   C. NEEDS_CORRECTION path (invalid payload) + resubmit
#   D. reviewer RBAC: anonymous 403 · staff reads · staff cannot VERIFIED ·
#      admin can · APPROVED_FOR_PUBLICATION admin-only
#   E. rejection + withdrawal paths
#   F. submitter isolation: wrong manage token 403 · unknown reference 404
#   G. unverified email cannot submit (428)
#   H. prohibited content rejected (bank-credential patterns)
#   I. rate limits: create-per-IP 429
#   J. spreadsheet upload: row-level errors + normalization + duplicates
#   K. PUBLIC PREDICATE: submissions never appear in /api/events (the §7.2
#      invariant — approval authorizes, it does not publish)
#   L. audit trail: every transition recorded
set -uo pipefail
ENG="http://127.0.0.1:3021"
XFF="203.0.113.$(( $(date +%s) % 250 + 2 ))"   # battery's own client identity
PASS=0; FAIL=0
OUT="$(dirname "$0")/../../platform/ops/reports/assets/submissions-battery-$(date -u +%Y-%m-%d).txt"
mkdir -p "$(dirname "$OUT")"

say() { printf '%s\n' "$*" | tee -a "$OUT"; }
check() { # check <label> <expected> <actual>
  if [ "$2" = "$3" ]; then say "PASS  $1 ($3)"; PASS=$((PASS+1)); else say "FAIL  $1 (expected $2, got $3)"; FAIL=$((FAIL+1)); fi
}
check_ne() { # check_ne <label> <not-this> <actual>
  if [ "$2" != "$3" ]; then say "PASS  $1 ($3)"; PASS=$((PASS+1)); else say "FAIL  $1 (must not be $3)"; FAIL=$((FAIL+1)); fi
}
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
jq_get() { python3 -c "import json,sys;d=json.load(sys.stdin);print(d$1)"; }

say "==== TicketHive submissions battery — $(date -u +%Y-%m-%dT%H:%M:%SZ) ===="

# --- A. template ---
CT=$(curl -s -o /tmp/thu-tpl.xlsx -w '%{content_type}' "$ENG/api/submissions/template")
SZ=$(stat -c%s /tmp/thu-tpl.xlsx)
MAGIC=$(head -c 2 /tmp/thu-tpl.xlsx)
check "A1 template content-type is xlsx" "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" "$CT"
[ "$MAGIC" = "PK" ] && { say "PASS  A2 template is a real zip/xlsx (magic PK)"; PASS=$((PASS+1)); } || { say "FAIL  A2 template magic is '$MAGIC'"; FAIL=$((FAIL+1)); }
[ "$SZ" -gt 5000 ] && { say "PASS  A3 template size sane ($SZ bytes)"; PASS=$((PASS+1)); } || { say "FAIL  A3 template suspiciously small ($SZ)"; FAIL=$((FAIL+1)); }

# --- B. lifecycle happy path ---
RESP=$(curl -s -X POST "$ENG/api/submissions" -H 'content-type: application/json' -H "x-forwarded-for: $XFF" -d '{"path":"organizer_event","submitter_name":"Battery Bot","submitter_email":"battery@example.com","submitter_org":"Battery Promotions"}')
REF=$(echo "$RESP" | jq_get "['reference']")
MT=$(echo "$RESP" | jq_get "['manage_token']")
VT=$(echo "$RESP" | jq_get "['verification']['token']")
check_ne "B1 draft reference minted" "" "$REF"
SAVE=$(curl -s -X POST "$ENG/api/submissions/$REF/save" -H "authorization: Bearer $MT" -H 'content-type: application/json' -d '{"payload":{"contact":{"name":"Battery Bot","email":"battery@example.com"},"organization":{"name":"Battery Promotions","kind":"company","city":"Harare","country":"ZW"},"event":{"name":"Battery Night One","category":"music","admission_kind":"paid","start_date":"2027-06-12","start_time":"19:30","timezone":"Africa/Harare","city":"Harare","country":"ZW","venue_name":"Battery Hall"},"admissions":{"currency":"USD","tiers":[{"name":"General","price":10,"quantity":100}]},"mediaLegal":{"rights_confirmation":true},"review":{"confirm_accuracy":true,"confirm_terms":true}}}')
check "B2 draft saved" "DRAFT" "$(echo "$SAVE" | jq_get "['status']")"
GATE=$(curl -s -X POST "$ENG/api/submissions/$REF/submit" -H "authorization: Bearer $MT" | jq_get "['error']" 2>/dev/null || echo none)
# unverified email → 428 before verification
C428=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$ENG/api/submissions/$REF/submit" -H "authorization: Bearer $MT")
check "G1 unverified email cannot submit (428)" "428" "$C428"
VRF=$(curl -s -X POST "$ENG/api/submissions/$REF/verify" -H 'content-type: application/json' -d "{\"token\":\"$VT\"}")
check "B3 email verified" "True" "$(echo "$VRF" | jq_get "['verified']")"
SUB=$(curl -s -X POST "$ENG/api/submissions/$REF/submit" -H "authorization: Bearer $MT")
check "B4 valid submission reaches UNDER_REVIEW" "UNDER_REVIEW" "$(echo "$SUB" | jq_get "['status']")"

# --- C. NEEDS_CORRECTION + resubmit ---
RESP2=$(curl -s -X POST "$ENG/api/submissions" -H 'content-type: application/json' -H "x-forwarded-for: $XFF" -d '{"path":"organizer_event","submitter_name":"Battery Bot Two","submitter_email":"battery2@example.com"}')
REF2=$(echo "$RESP2" | jq_get "['reference']"); MT2=$(echo "$RESP2" | jq_get "['manage_token']"); VT2=$(echo "$RESP2" | jq_get "['verification']['token']")
curl -s -X POST "$ENG/api/submissions/$REF2/save" -H "authorization: Bearer $MT2" -H 'content-type: application/json' -d '{"payload":{"contact":{"name":"Battery Bot Two","email":"battery2@example.com"},"event":{"name":"Broken Night","category":"music","admission_kind":"paid","start_date":"garbage","timezone":"Mars/Olympus","city":"","country":"XX","venue_name":""},"review":{"confirm_accuracy":true,"confirm_terms":true}}}' >/dev/null
curl -s -X POST "$ENG/api/submissions/$REF2/verify" -H 'content-type: application/json' -d "{\"token\":\"$VT2\"}" >/dev/null
SUB2=$(curl -s -X POST "$ENG/api/submissions/$REF2/submit" -H "authorization: Bearer $MT2")
check "C1 invalid payload lands NEEDS_CORRECTION" "NEEDS_CORRECTION" "$(echo "$SUB2" | jq_get "['status']")"
NREASONS=$(echo "$SUB2" | jq_get "['validation']['reasons']" | python3 -c 'import sys;print(len(eval(sys.stdin.read().strip() or "[]")))' 2>/dev/null || echo "?")
[ "${NREASONS:-0}" -gt 2 ] 2>/dev/null && { say "PASS  C2 correction reasons enumerated ($NREASONS)"; PASS=$((PASS+1)); } || { say "FAIL  C2 correction reasons ($NREASONS)"; FAIL=$((FAIL+1)); }
# fix and resubmit
curl -s -X POST "$ENG/api/submissions/$REF2/save" -H "authorization: Bearer $MT2" -H 'content-type: application/json' -d '{"payload":{"contact":{"name":"Battery Bot Two","email":"battery2@example.com"},"organization":{"name":"Battery Two Promotions","kind":"company","city":"Bulawayo","country":"ZW"},"event":{"name":"Fixed Night","category":"comedy","admission_kind":"free_registration","start_date":"2027-07-03","timezone":"Africa/Harare","city":"Bulawayo","country":"ZW","venue_name":"Battery Room"},"mediaLegal":{"rights_confirmation":true},"review":{"confirm_accuracy":true,"confirm_terms":true}}}' >/dev/null
SUB2B=$(curl -s -X POST "$ENG/api/submissions/$REF2/submit" -H "authorization: Bearer $MT2")
check "C3 corrected resubmission reaches UNDER_REVIEW" "UNDER_REVIEW" "$(echo "$SUB2B" | jq_get "['status']")"

# --- D. reviewer RBAC ---
C403=$(code "$ENG/api/catalog/submissions")
check "D1 anonymous review list 403" "403" "$C403"
C200=$(code -H 'authorization: Bearer demo-staff' "$ENG/api/catalog/submissions")
check "D2 staff review list 200" "200" "$C200"
CS=$(curl -s -X POST "$ENG/api/catalog/submissions/$REF/transition" -H 'authorization: Bearer demo-staff' -H 'content-type: application/json' -d '{"to":"VERIFIED"}' | jq_get "['error']" 2>/dev/null)
check "D3 staff cannot VERIFIED (admin_required)" "ADMIN_REQUIRED" "$CS"
CA=$(curl -s -X POST "$ENG/api/catalog/submissions/$REF/transition" -H 'authorization: Bearer demo-admin' -H 'content-type: application/json' -d '{"to":"VERIFIED","note":"battery: contact + rights verified"}' | jq_get "['submission']['status']")
check "D4 admin marks VERIFIED" "VERIFIED" "$CA"
CAP=$(curl -s -X POST "$ENG/api/catalog/submissions/$REF/transition" -H 'authorization: Bearer demo-admin' -H 'content-type: application/json' -d '{"to":"APPROVED_FOR_PUBLICATION","note":"battery: authorized"}' | jq_get "['submission']['status']")
check "D5 admin approves for publication" "APPROVED_FOR_PUBLICATION" "$CAP"
CL=$(curl -s -X POST "$ENG/api/catalog/submissions/$REF/link" -H 'authorization: Bearer demo-staff' -H 'content-type: application/json' -d '{"org_id":"corg_738cbfa769944e19"}' | jq_get "['error']" 2>/dev/null)
case "$CL" in ADMIN_REQUIRED|FORBIDDEN) say "PASS  D6 linkage is admin-only ($CL — route RBAC guards it before the handler)"; PASS=$((PASS+1));; *) say "FAIL  D6 staff linked a submission ($CL)"; FAIL=$((FAIL+1));; esac

# --- E. rejection + withdrawal ---
CR=$(curl -s -X POST "$ENG/api/catalog/submissions/$REF2/transition" -H 'authorization: Bearer demo-admin' -H 'content-type: application/json' -d '{"to":"REJECTED","note":"battery: not a fit this cycle"}' | jq_get "['submission']['status']")
check "E1 rejection path" "REJECTED" "$CR"
RESP3=$(curl -s -X POST "$ENG/api/submissions" -H 'content-type: application/json' -H "x-forwarded-for: $XFF" -d '{"path":"public_recommendation","submitter_name":"Battery Recommender","submitter_email":"rec3@example.com"}')
REF3=$(echo "$RESP3" | jq_get "['reference']"); MT3=$(echo "$RESP3" | jq_get "['manage_token']"); VT3=$(echo "$RESP3" | jq_get "['verification']['token']")
curl -s -X POST "$ENG/api/submissions/$REF3/save" -H "authorization: Bearer $MT3" -H 'content-type: application/json' -d '{"payload":{"contact":{"name":"Battery Recommender","email":"rec3@example.com"},"event":{"name":"Some Festival I Like","city":"Nairobi","country":"KE"},"review":{"confirm_accuracy":true,"confirm_terms":true}}}' >/dev/null
curl -s -X POST "$ENG/api/submissions/$REF3/verify" -H 'content-type: application/json' -d "{\"token\":\"$VT3\"}" >/dev/null
curl -s -X POST "$ENG/api/submissions/$REF3/submit" -H "authorization: Bearer $MT3" >/dev/null
CW=$(curl -s -X POST "$ENG/api/submissions/$REF3/withdraw" -H "authorization: Bearer $MT3" | jq_get "['status']")
check "E2 withdrawal path (recommendation)" "WITHDRAWN" "$CW"

# --- F. isolation ---
CW403=$(curl -s -o /dev/null -w '%{http_code}' "$ENG/api/submissions/$REF" -H 'authorization: Bearer totally-wrong-key')
check "F1 wrong manage token 403" "403" "$CW403"
CN404=$(curl -s -o /dev/null -w '%{http_code}' "$ENG/api/submissions/THS-0000-NOPE" -H "authorization: Bearer $MT")
check "F2 unknown reference 404 (no existence oracle)" "404" "$CN404"

# --- H. prohibited content ---
RESPH=$(curl -s -X POST "$ENG/api/submissions" -H 'content-type: application/json' -H "x-forwarded-for: $XFF" -d '{"path":"organizer_event","submitter_name":"Battery Banker","submitter_email":"banker@example.com"}')
REFH=$(echo "$RESPH" | jq_get "['reference']"); MTH=$(echo "$RESPH" | jq_get "['manage_token']"); VTH=$(echo "$RESPH" | jq_get "['verification']['token']")
curl -s -X POST "$ENG/api/submissions/$REFH/save" -H "authorization: Bearer $MTH" -H 'content-type: application/json' -d '{"payload":{"contact":{"name":"Battery Banker","email":"banker@example.com"},"organization":{"name":"Shady Nights Ltd","kind":"company","city":"Harare","country":"ZW","description":"Our bank account number is 0123456789 and the SWIFT code is CBLZZWHX, pin: 4567"},"event":{"name":"Shady Night","category":"music","admission_kind":"paid","start_date":"2027-08-08","timezone":"Africa/Harare","city":"Harare","country":"ZW","venue_name":"Somewhere"},"admissions":{"currency":"USD","tiers":[{"name":"GA","price":5,"quantity":10}]},"mediaLegal":{"rights_confirmation":true},"review":{"confirm_accuracy":true,"confirm_terms":true}}}' >/dev/null
curl -s -X POST "$ENG/api/submissions/$REFH/verify" -H 'content-type: application/json' -d "{\"token\":\"$VTH\"}" >/dev/null
SUBH=$(curl -s -X POST "$ENG/api/submissions/$REFH/submit" -H "authorization: Bearer $MTH")
PROHIB=$(echo "$SUBH" | python3 -c 'import json,sys;d=json.load(sys.stdin);rs=d["validation"]["reasons"];print(any("never asks" in r["message"] or "SWIFT" in r["message"] or "PINs" in r["message"] for r in rs))')
check "H1 prohibited bank-credential content rejected" "True" "$PROHIB"
check "H2 prohibited submission stays NEEDS_CORRECTION" "NEEDS_CORRECTION" "$(echo "$SUBH" | jq_get "['status']")"

# --- I. rate limit (create) — burn the window for a distinct IP via XFF ---
BURNED=0
for i in $(seq 1 6); do
  C=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$ENG/api/submissions" -H 'content-type: application/json' -H 'x-forwarded-for: 198.51.100.99' -d "{\"path\":\"public_recommendation\",\"submitter_name\":\"Burn $i\",\"submitter_email\":\"burn$i@example.com\"}")
  [ "$C" = "429" ] && BURNED=$((BURNED+1))
done
[ "$BURNED" -ge 1 ] && { say "PASS  I1 create rate limit trips to 429 (seen $BURNED×)"; PASS=$((PASS+1)); } || { say "FAIL  I1 rate limit never tripped"; FAIL=$((FAIL+1)); }

# --- J. spreadsheet upload (bad rows + normalization + duplicates) ---
python3 - << 'PYEOF' > /tmp/thu-upload.json
import base64, io, json
try:
    import openpyxl
    wb = openpyxl.Workbook()
    ws = wb.active; ws.title = "Events"
    ws.append(["event_name","start_date","timezone","city","country","venue_name","category","admission_kind"])
    ws.append(["Battery Cricket Double Header","2027-05-09","Africa/Harare","Harare","ZW","Test Oval","sports","paid"])
    ws.append(["Battery Cricket Double Header","2027-05-09","Africa/Harare","Harare","ZW","Test Oval","sports","paid"])  # duplicate
    ws.append(["Bad Ambiguous Date","09/05/2027","Africa/Harare","Harare","ZW","Test Oval","sports","paid"])  # ambiguous DD/MM vs MM/DD
    ws2 = wb.create_sheet("Admissions")
    ws2.append(["event_name","tier_name","currency","price","quantity"])
    ws2.append(["Battery Cricket Double Header","Grass","usd","10.00","500"])
    ws2.append(["Battery Cricket Double Header","Pavilion","rand","40.00","100"])
    buf = io.BytesIO(); wb.save(buf)
    print(json.dumps({"filename":"battery.xlsx","content_base64":base64.b64encode(buf.getvalue()).decode()}))
except ImportError:
    print(json.dumps({"filename":"battery.xlsx","content_base64":""}))
PYEOF
UP=$(curl -s -X POST "$ENG/api/submissions/upload" -H 'content-type: application/json' -H "x-forwarded-for: $XFF" -d @/tmp/thu-upload.json)
UPSUM=$(echo "$UP" | jq_get "['summary']")
echo "$UPSUM" | grep -q "'currencies': \['USD', 'ZAR'\]" && { say "PASS  J1 currency normalization (usd→USD, rand→ZAR)"; PASS=$((PASS+1)); } || { say "FAIL  J1 currency normalization: $UPSUM"; FAIL=$((FAIL+1)); }
DUP=$(echo "$UP" | jq_get "['summary']['duplicates']")
check "J2 in-file duplicate detected" "1" "$DUP"
AMB=$(echo "$UP" | python3 -c 'import json,sys;d=json.load(sys.stdin);rows=[r for r in d["rows"] if r["sheet"]=="Events"];print(any("ambiguous" in (r["errors"][0]["message"] if r["errors"] else "") for r in rows))')
check "J3 ambiguous date rejected with reason" "True" "$AMB"

# --- K. public predicate: submissions NEVER in /api/events ---
EVENTS=$(curl -s "$ENG/api/events" | python3 -c 'import json,sys;d=json.load(sys.stdin);evs=d["events"];names=" ".join(e.get("title","") for e in evs);print("LEAK" if ("Battery Night One" in names or "Harare T20 International" in names or "Zim Cricket Summer" in names) else "CLEAN")')
check "K1 approved submissions never surface in /api/events" "CLEAN" "$EVENTS"

# --- L. audit trail ---
AUD=$(curl -s -H 'authorization: Bearer demo-staff' "$ENG/api/catalog/submissions/audit")
ALINK=$(echo "$AUD" | python3 -c 'import json,sys;evs=json.load(sys.stdin)["events"];print(any(e["to_status"]=="APPROVED_FOR_PUBLICATION" for e in evs))')
check "L1 audit feed records the approval" "True" "$ALINK"
ACOUNT=$(echo "$AUD" | python3 -c 'import json,sys;print(len(json.load(sys.stdin)["events"]) >= 10)')
check "L2 audit feed is a full trail (≥10 events)" "True" "$ACOUNT"

say "==== battery result: $PASS PASS · $FAIL FAIL ===="
[ "$FAIL" = 0 ] && say "VERDICT: GREEN" || say "VERDICT: RED"
exit $([ "$FAIL" = 0 ] && echo 0 || echo 1)
