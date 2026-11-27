#!/usr/bin/env bash
# submissions-battery.sh — TH-CATALOG-INGEST-UX-01-LR03 §7 evidence battery.
# HERMETIC: starts its OWN engine instances on scratch DBs + scratch ports,
# runs every assertion against them, and tears them down. Nothing touches
# the dev runtime (data/engine.db :3021).
#
# Covers (LR03 §3 security repairs + §5 bulk contract + §7 gates):
#   A. template download is a real xlsx (6 sheets incl. Organizations)
#   B. lifecycle: draft → outbox email verification → submit → UNDER_REVIEW
#   C. NEEDS_CORRECTION path (invalid payload) + resubmit
#   D. reviewer RBAC: anonymous 403 · fan 403 · staff reads · staff cannot
#      VERIFIED · admin can · APPROVED_FOR_PUBLICATION admin-only · linkage
#      admin-only (route RBAC)
#   E. rejection + withdrawal paths
#   F. submitter isolation: wrong manage token 403 · cross-account 403 ·
#      unknown reference 404 (no existence oracle)
#   G. unverified email cannot submit (428)
#   H. prohibited content rejected (bank-credential patterns)
#   I. rate limits: create-per-identity 429 at depth=1 (battery = trusted
#      proxy) AND XFF spoofing does NOT mint buckets at depth=0
#   J. spreadsheet: row-level errors + normalization + duplicates +
#      CROSS-SHEET relationships + durable binding + re-upload replace +
#      upload-with-errors cannot pass submit + reviewer visibility +
#      unbound preview stays validation-only
#   K. PUBLIC PREDICATE: submissions never appear in /api/events (§7.2)
#   L. audit trail: every transition recorded
#   M. email verification security: token NEVER in any API response; a
#      guessed/wrong token fails; only the outbox (mailbox) token verifies
#   N. environment boundary: TH_ENV=public refuses seeded demo tokens
set -uo pipefail

cd "$(dirname "$0")/../mini-services/engine-core"

SCRATCH="$(mktemp -d /tmp/th-battery-XXXXXX)"
ENG="http://127.0.0.1:3099"
ENG0="http://127.0.0.1:3098"
ENGP="http://127.0.0.1:3097"
PASS=0; FAIL=0
OUT="$(pwd)/../../platform/ops/reports/assets/submissions-battery-$(date -u +%Y-%m-%d).txt"
mkdir -p "$(dirname "$OUT")"

say() { printf '%s\n' "$*" | tee -a "$OUT"; }
check() { if [ "$2" = "$3" ]; then say "PASS  $1 ($3)"; PASS=$((PASS+1)); else say "FAIL  $1 (expected $2, got $3)"; FAIL=$((FAIL+1)); fi; }
check_ne() { if [ "$2" != "$3" ]; then say "PASS  $1 ($3)"; PASS=$((PASS+1)); else say "FAIL  $1 (must not be $2)"; FAIL=$((FAIL+1)); fi; }
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
jq_get() { python3 -c "import json,sys;d=json.load(sys.stdin);print(d$1)" 2>/dev/null || echo ""; }
outbox_token() { # outbox_token <ref>
  python3 -c "
import re, glob
files = sorted(glob.glob('$SCRATCH/mail-outbox/*$1*'))
msg = open(files[-1]).read() if files else ''
m = re.search(r'^    (\S+)$', msg, re.M)
print(m.group(1) if m else '')
"
}

cleanup() {
  [ -n "${ENG_PID:-}" ] && kill "$ENG_PID" 2>/dev/null
  [ -n "${ENG0_PID:-}" ] && kill "$ENG0_PID" 2>/dev/null
  [ -n "${ENGP_PID:-}" ] && kill "$ENGP_PID" 2>/dev/null
  rm -rf "$SCRATCH"
}
trap cleanup EXIT

say "==== TicketHive submissions battery (LR03 hermetic) — $(date -u +%Y-%m-%dT%H:%M:%SZ) ===="
say "scratch: $SCRATCH"

# --- start the hermetic engines ---
# TH-SOURCE-CONVERGENCE-01 (2026-11-27): the dev-rig engines now carry the
# explicit ENGINE_DEMO_TOKENS=1 opt-in — the unified demo-cast gate requires
# it (MR !3's LR05 contract) alongside the default TH_ENV=dev. This is a
# deliberate local authorization for the reviewer personas only; every
# assertion is unchanged. The TH_ENV=public engine below deliberately does
# NOT opt in, so N1/N2 keep proving the pure public boundary.
TH_DB_PATH="$SCRATCH/engine.db" TH_PORT=3099 TH_TRUSTED_PROXY_DEPTH=1 ENGINE_DEMO_TOKENS=1 \
  TH_SUBMISSION_MAIL_MODE=local-dev TH_MAIL_OUTBOX_DIR="$SCRATCH/mail-outbox" \
  bun src/index.ts >"$SCRATCH/engine.log" 2>&1 &
ENG_PID=$!
# depth=0 instance (spoofing negative test) on a SEPARATE scratch DB
TH_DB_PATH="$SCRATCH/engine0.db" TH_PORT=3098 TH_TRUSTED_PROXY_DEPTH=0 ENGINE_DEMO_TOKENS=1 \
  TH_SUBMISSION_MAIL_MODE=local-dev TH_MAIL_OUTBOX_DIR="$SCRATCH/mail0-outbox" \
  bun src/index.ts >"$SCRATCH/engine0.log" 2>&1 &
ENG0_PID=$!
# TH_ENV=public instance (demo-token boundary test) on a SEPARATE scratch DB
TH_DB_PATH="$SCRATCH/enginep.db" TH_PORT=3097 TH_ENV=public \
  TH_SUBMISSION_MAIL_MODE=local-dev TH_MAIL_OUTBOX_DIR="$SCRATCH/mailp-outbox" \
  bun src/index.ts >"$SCRATCH/enginep.log" 2>&1 &
ENGP_PID=$!

ok=0
for i in $(seq 1 60); do
  ok=0
  [ "$(code --max-time 2 "$ENG/api/health")" = "200" ] && ok=$((ok+1))
  [ "$(code --max-time 2 "$ENG0/api/health")" = "200" ] && ok=$((ok+1))
  [ "$(code --max-time 2 "$ENGP/api/health")" = "200" ] && ok=$((ok+1))
  [ "$ok" = "3" ] && break
  sleep 1
done
if [ "${ok:-0}" != "3" ]; then say "FAIL  engines did not become healthy"; exit 1; fi
say "engines up (3099 depth=1 · 3098 depth=0 · 3097 public-env)"

# The battery IS the trusted proxy at depth=1: the single XFF entry it sets
# is the identity the engine resolves (exactly what a real proxy appends).
XFF="203.0.113.77"
H_PROXY=(-H "x-forwarded-for: $XFF")

# --- A. template ---
CT=$(curl -s -o "$SCRATCH/tpl.xlsx" -w '%{content_type}' "${H_PROXY[@]}" "$ENG/api/submissions/template")
SZ=$(stat -c%s "$SCRATCH/tpl.xlsx")
MAGIC=$(head -c 2 "$SCRATCH/tpl.xlsx")
check "A1 template content-type is xlsx" "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" "$CT"
[ "$MAGIC" = "PK" ] && { say "PASS  A2 template is a real zip/xlsx (magic PK)"; PASS=$((PASS+1)); } || { say "FAIL  A2 template magic is '$MAGIC'"; FAIL=$((FAIL+1)); }
[ "$SZ" -gt 5000 ] && { say "PASS  A3 template size sane ($SZ bytes)"; PASS=$((PASS+1)); } || { say "FAIL  A3 suspiciously small ($SZ)"; FAIL=$((FAIL+1)); }
SHEETS=$(python3 -c "
import zipfile
import xml.etree.ElementTree as ET
z = zipfile.ZipFile('$SCRATCH/tpl.xlsx')
wb = z.read('xl/workbook.xml').decode()
ns = {'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
names = [s.get('name') for s in ET.fromstring(wb).findall('.//m:sheet', ns)]
print(','.join(names))
")
check "A4 template sheets include Organizations + rights/evidence columns" \
  "Read me,Events,Admissions,Venues,Organizations,Contacts,Examples" "$SHEETS"

# --- B. lifecycle happy path (with the outbox delivery contract) ---
RESP=$(curl -s -X POST "$ENG/api/submissions" -H 'content-type: application/json' "${H_PROXY[@]}" -d '{"path":"organizer_event","submitter_name":"Battery Bot","submitter_email":"battery@example.com","submitter_org":"Battery Promotions"}')
REF=$(echo "$RESP" | jq_get "['reference']")
MT=$(echo "$RESP" | jq_get "['manage_token']")
DELIVERY=$(echo "$RESP" | jq_get "['verification']['delivery']")
TOKEN_IN_RESP=$(echo "$RESP" | jq_get "['verification']['token']")
check_ne "B1 draft reference minted" "" "$REF"
check "B1b verification token NOT in the response (delivery contract)" "" "$TOKEN_IN_RESP"
check_ne "B1c delivery descriptor present" "" "$DELIVERY"
sleep 0.3
VT=$(outbox_token "$REF")
check_ne "B1d verification token retrieved from the MAIL OUTBOX (mailbox possession)" "" "$VT"

SAVE=$(curl -s -X POST "$ENG/api/submissions/$REF/save" -H "authorization: Bearer $MT" -H 'content-type: application/json' -d '{"payload":{"contact":{"name":"Battery Bot","email":"battery@example.com"},"organization":{"name":"Battery Promotions","kind":"company","city":"Harare","country":"ZW"},"event":{"name":"Battery Night One","category":"music","admission_kind":"paid","start_date":"2027-06-12","start_time":"19:30","timezone":"Africa/Harare","city":"Harare","country":"ZW","venue_name":"Battery Hall"},"admissions":{"currency":"USD","tiers":[{"name":"General","price":10,"quantity":100}]},"mediaLegal":{"rights_confirmation":true},"review":{"confirm_accuracy":true,"confirm_terms":true}}}')
check "B2 draft saved" "DRAFT" "$(echo "$SAVE" | jq_get "['status']")"
C428=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$ENG/api/submissions/$REF/submit" -H "authorization: Bearer $MT")
check "G1 unverified email cannot submit (428)" "428" "$C428"
C403=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$ENG/api/submissions/$REF/verify" -H 'content-type: application/json' -d '{"token":"guessed-wrong-token"}')
check "M1 guessed verification token fails (403)" "403" "$C403"
VER=$(curl -s -X POST "$ENG/api/submissions/$REF/verify" -H 'content-type: application/json' -d "{\"token\":\"$VT\"}")
check "B3 email verified via the outbox token" "True" "$(echo "$VER" | jq_get "['verified']")"
SUB=$(curl -s -X POST "$ENG/api/submissions/$REF/submit" -H "authorization: Bearer $MT" "${H_PROXY[@]}")
check "B4 valid submission reaches UNDER_REVIEW" "UNDER_REVIEW" "$(echo "$SUB" | jq_get "['status']")"

# --- C. NEEDS_CORRECTION path ---
RESP2=$(curl -s -X POST "$ENG/api/submissions" -H 'content-type: application/json' -H "x-forwarded-for: 203.0.113.78" -d '{"path":"organizer_event","submitter_name":"Battery Bot","submitter_email":"battery2@example.com"}')
REF2=$(echo "$RESP2" | jq_get "['reference']")
MT2=$(echo "$RESP2" | jq_get "['manage_token']")
VT2=$(outbox_token "$REF2")
curl -s -X POST "$ENG/api/submissions/$REF2/verify" -H 'content-type: application/json' -d "{\"token\":\"$VT2\"}" > /dev/null
curl -s -X POST "$ENG/api/submissions/$REF2/save" -H "authorization: Bearer $MT2" -H 'content-type: application/json' -d '{"payload":{"contact":{"name":"Battery Bot","email":"battery2@example.com"},"organization":{"name":"Broken Org","kind":"company"},"event":{"name":"Broken Event","category":"notacategory"}}}' > /dev/null
SUB2=$(curl -s -X POST "$ENG/api/submissions/$REF2/submit" -H "authorization: Bearer $MT2" -H "x-forwarded-for: 203.0.113.78")
check "C1 invalid payload lands NEEDS_CORRECTION" "NEEDS_CORRECTION" "$(echo "$SUB2" | jq_get "['status']")"
REASONS=$(echo "$SUB2" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(len(d["validation"]["reasons"]))')
[ "${REASONS:-0}" -ge "3" ] && { say "PASS  C2 correction reasons enumerated ($REASONS)"; PASS=$((PASS+1)); } || { say "FAIL  C2 correction reasons ($REASONS)"; FAIL=$((FAIL+1)); }
curl -s -X POST "$ENG/api/submissions/$REF2/save" -H "authorization: Bearer $MT2" -H 'content-type: application/json' -d '{"payload":{"contact":{"name":"Battery Bot","email":"battery2@example.com"},"organization":{"name":"Fixed Org","kind":"company","city":"Harare","country":"ZW"},"event":{"name":"Fixed Event","category":"music","admission_kind":"paid","start_date":"2027-07-12","timezone":"Africa/Harare","city":"Harare","country":"ZW","venue_name":"Fixed Hall"},"admissions":{"currency":"USD","tiers":[{"name":"General","price":8,"quantity":50}]},"mediaLegal":{"rights_confirmation":true},"review":{"confirm_accuracy":true,"confirm_terms":true}}}' > /dev/null
SUB3=$(curl -s -X POST "$ENG/api/submissions/$REF2/submit" -H "authorization: Bearer $MT2" -H "x-forwarded-for: 203.0.113.78")
check "C3 corrected resubmission reaches UNDER_REVIEW" "UNDER_REVIEW" "$(echo "$SUB3" | jq_get "['status']")"

# --- D. reviewer RBAC ---
D1=$(curl -s -o /dev/null -w '%{http_code}' "$ENG/api/catalog/submissions")
check "D1 anonymous review list 403" "403" "$D1"
D1b=$(curl -s -o /dev/null -w '%{http_code}' "$ENG/api/catalog/submissions" -H "authorization: Bearer demo-fan-battery")
# TH-SOURCE-CONVERGENCE-01: a PRESENTED bearer that resolves to no identity is
# 401 (MR !3's LR05 S01 refinement — authentication failed), not the old
# blanket 403. The refusal property is unchanged and strictly more precise.
check "D1b unknown fan-class bearer refused at the review list (401 credential-not-accepted)" "401" "$D1b"
D2=$(curl -s -o /dev/null -w '%{http_code}' "$ENG/api/catalog/submissions" -H "authorization: Bearer demo-staff")
check "D2 staff review list 200" "200" "$D2"
SUBID=$(curl -s "$ENG/api/catalog/submissions" -H "authorization: Bearer demo-staff" | python3 -c 'import json,sys; print(json.load(sys.stdin)["submissions"][0]["id"])')
D3=$(curl -s -X POST "$ENG/api/catalog/submissions/$SUBID/transition" -H "authorization: Bearer demo-staff" -H 'content-type: application/json' -d '{"to":"VERIFIED"}' | jq_get "['error']")
check "D3 staff cannot VERIFIED (admin_required)" "ADMIN_REQUIRED" "$D3"
D4=$(curl -s -X POST "$ENG/api/catalog/submissions/$SUBID/transition" -H "authorization: Bearer demo-admin" -H 'content-type: application/json' -d '{"to":"VERIFIED"}' | jq_get "['submission']['status']")
check "D4 admin marks VERIFIED" "VERIFIED" "$D4"
D5=$(curl -s -X POST "$ENG/api/catalog/submissions/$SUBID/transition" -H "authorization: Bearer demo-admin" -H 'content-type: application/json' -d '{"to":"APPROVED_FOR_PUBLICATION"}' | jq_get "['submission']['status']")
check "D5 admin approves for publication" "APPROVED_FOR_PUBLICATION" "$D5"
D6=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$ENG/api/catalog/submissions/$SUBID/link" -H "authorization: Bearer demo-staff" -H 'content-type: application/json' -d '{"org_id":"corg_x"}')
check "D6 linkage is admin-only (staff 403 at the RBAC route guard)" "403" "$D6"

# --- E. rejection + withdrawal ---
RESP3=$(curl -s -X POST "$ENG/api/submissions" -H 'content-type: application/json' -H "x-forwarded-for: 203.0.113.79" -d '{"path":"organizer_event","submitter_name":"Battery Bot","submitter_email":"battery3@example.com"}')
REF3=$(echo "$RESP3" | jq_get "['reference']"); MT3=$(echo "$RESP3" | jq_get "['manage_token']")
VT3=$(outbox_token "$REF3")
curl -s -X POST "$ENG/api/submissions/$REF3/verify" -H 'content-type: application/json' -d "{\"token\":\"$VT3\"}" > /dev/null
curl -s -X POST "$ENG/api/submissions/$REF3/save" -H "authorization: Bearer $MT3" -H 'content-type: application/json' -d '{"payload":{"contact":{"name":"Battery Bot","email":"battery3@example.com"},"organization":{"name":"Rej Org","kind":"company","city":"Harare","country":"ZW"},"event":{"name":"Rej Event","category":"music","admission_kind":"paid","start_date":"2027-08-12","timezone":"Africa/Harare","city":"Harare","country":"ZW","venue_name":"Rej Hall"},"admissions":{"currency":"USD","tiers":[{"name":"General","price":5,"quantity":10}]},"mediaLegal":{"rights_confirmation":true},"review":{"confirm_accuracy":true,"confirm_terms":true}}}' > /dev/null
curl -s -X POST "$ENG/api/submissions/$REF3/submit" -H "authorization: Bearer $MT3" -H "x-forwarded-for: 203.0.113.79" > /dev/null
SUBID3=$(curl -s "$ENG/api/catalog/submissions?q=$REF3" -H "authorization: Bearer demo-staff" | REF3="$REF3" python3 -c 'import json,sys,os; subs=[s for s in json.load(sys.stdin)["submissions"] if s["reference"]==os.environ["REF3"]]; print(subs[0]["id"])')
E1=$(curl -s -X POST "$ENG/api/catalog/submissions/$SUBID3/transition" -H "authorization: Bearer demo-admin" -H 'content-type: application/json' -d '{"to":"REJECTED","note":"not a fit"}' | jq_get "['submission']['status']")
check "E1 rejection path" "REJECTED" "$E1"
RESP4=$(curl -s -X POST "$ENG/api/submissions" -H 'content-type: application/json' -H "x-forwarded-for: 203.0.113.80" -d '{"path":"public_recommendation","submitter_name":"Battery Bot","submitter_email":"battery4@example.com"}')
REF4=$(echo "$RESP4" | jq_get "['reference']"); MT4=$(echo "$RESP4" | jq_get "['manage_token']")
VT4=$(outbox_token "$REF4")
curl -s -X POST "$ENG/api/submissions/$REF4/verify" -H 'content-type: application/json' -d "{\"token\":\"$VT4\"}" > /dev/null
curl -s -X POST "$ENG/api/submissions/$REF4/save" -H "authorization: Bearer $MT4" -H 'content-type: application/json' -d '{"payload":{"event":{"name":"Cool Scene Night","city":"Harare","country":"ZW"},"review":{"confirm_accuracy":true,"confirm_terms":true}}}' > /dev/null
curl -s -X POST "$ENG/api/submissions/$REF4/submit" -H "authorization: Bearer $MT4" -H "x-forwarded-for: 203.0.113.80" > /dev/null
E2=$(curl -s -X POST "$ENG/api/submissions/$REF4/withdraw" -H "authorization: Bearer $MT4" | jq_get "['status']")
check "E2 withdrawal path (recommendation)" "WITHDRAWN" "$E2"

# --- F. submitter isolation ---
F1=$(curl -s -o /dev/null -w '%{http_code}' "$ENG/api/submissions/$REF" -H "authorization: Bearer wrong-token-entirely")
check "F1 wrong manage token 403" "403" "$F1"
F1b=$(curl -s -o /dev/null -w '%{http_code}' "$ENG/api/submissions/$REF" -H "authorization: Bearer $MT2")
check "F1b cross-account manage token 403 (submitter isolation)" "403" "$F1b"
F2=$(curl -s -o /dev/null -w '%{http_code}' "$ENG/api/submissions/THS-0000-NOPE00" -H "authorization: Bearer $MT")
check "F2 unknown reference 404 (no existence oracle)" "404" "$F2"

# --- H. prohibited content ---
RESP5=$(curl -s -X POST "$ENG/api/submissions" -H 'content-type: application/json' -H "x-forwarded-for: 203.0.113.81" -d '{"path":"organizer_event","submitter_name":"Battery Bot","submitter_email":"battery5@example.com"}')
REF5=$(echo "$RESP5" | jq_get "['reference']"); MT5=$(echo "$RESP5" | jq_get "['manage_token']")
VT5=$(outbox_token "$REF5")
curl -s -X POST "$ENG/api/submissions/$REF5/verify" -H 'content-type: application/json' -d "{\"token\":\"$VT5\"}" > /dev/null
curl -s -X POST "$ENG/api/submissions/$REF5/save" -H "authorization: Bearer $MT5" -H 'content-type: application/json' -d '{"payload":{"contact":{"name":"Battery Bot","email":"battery5@example.com"},"organization":{"name":"Banky Org","kind":"company","city":"Harare","country":"ZW","notes":"bank account: 0123456789 swift: COBAZWHX"},"event":{"name":"Banky Event","category":"music","admission_kind":"paid","start_date":"2027-09-12","timezone":"Africa/Harare","city":"Harare","country":"ZW","venue_name":"Banky Hall"},"admissions":{"currency":"USD","tiers":[{"name":"General","price":5,"quantity":10}]},"mediaLegal":{"rights_confirmation":true},"review":{"confirm_accuracy":true,"confirm_terms":true}}}' > /dev/null
SUB5=$(curl -s -X POST "$ENG/api/submissions/$REF5/submit" -H "authorization: Bearer $MT5" -H "x-forwarded-for: 203.0.113.81")
H_PROHIBITED=$(echo "$SUB5" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(any("bank" in r["message"].lower() or "swift" in r["message"].lower() for r in d["validation"]["reasons"]))')
check "H1 prohibited bank-credential content rejected" "True" "$H_PROHIBITED"
check "H2 prohibited submission stays NEEDS_CORRECTION" "NEEDS_CORRECTION" "$(echo "$SUB5" | jq_get "['status']")"

# --- I. rate limits ---
SEEN=0
for i in 1 2 3 4 5 6 7; do
  C=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$ENG/api/submissions" -H 'content-type: application/json' -H "x-forwarded-for: 203.0.113.82" -d '{"path":"organizer_event","submitter_name":"Rate Bot","submitter_email":"rate'$i'@example.com"}')
  [ "$C" = "429" ] && { SEEN=$((SEEN+1)); }
done
check "I1 create rate limit trips to 429 at depth=1 (seen ${SEEN}x)" "2" "$SEEN"
SEEN0=0
for i in 1 2 3 4 5 6 7 8; do
  C=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$ENG0/api/submissions" -H 'content-type: application/json' -H "x-forwarded-for: 198.51.100.$i" -d '{"path":"organizer_event","submitter_name":"Spoof Bot","submitter_email":"spoof'$i'@example.com"}')
  [ "$C" = "429" ] && SEEN0=$((SEEN0+1))
done
check "I2 XFF spoofing does NOT mint buckets at depth=0 (429 seen ${SEEN0}x)" "3" "$SEEN0"

# --- N. environment boundary: TH_ENV=public refuses demo tokens ---
NP=$(curl -s -o /dev/null -w '%{http_code}' "$ENGP/api/catalog/submissions" -H "authorization: Bearer demo-admin")
# TH-SOURCE-CONVERGENCE-01: refusal status is 401 under the unified contract —
# MR !3's S01 refinement returns "credential not accepted in this
# environment" for a presented-but-refused bearer, which is exactly the
# demo-cast boundary being asserted (stronger and more precise than 403).
check "N1 public env refuses the seeded demo-admin token (401 credential-not-accepted)" "401" "$NP"
NP2=$(curl -s -o /dev/null -w '%{http_code}' "$ENGP/api/catalog/submissions" -H "authorization: Bearer demo-staff")
check "N2 public env refuses the seeded demo-staff token (401 credential-not-accepted)" "401" "$NP2"

# --- J. spreadsheet: binding + cross-sheet validation + re-upload ---
RESP6=$(curl -s -X POST "$ENG/api/submissions" -H 'content-type: application/json' -H "x-forwarded-for: 203.0.113.83" -d '{"path":"promoter_tour","submitter_name":"Sheet Bot","submitter_email":"sheet@example.com"}')
REF6=$(echo "$RESP6" | jq_get "['reference']"); MT6=$(echo "$RESP6" | jq_get "['manage_token']")
VT6=$(outbox_token "$REF6")
curl -s -X POST "$ENG/api/submissions/$REF6/verify" -H 'content-type: application/json' -d "{\"token\":\"$VT6\"}" > /dev/null

# committed synthetic fixtures (tests/fixtures/, generated by
# mini-services/engine-core/scripts/gen-battery-spreadsheets.ts —
# deterministic, no real data)
cp ../../tests/fixtures/spreadsheet-bad.xlsx "$SCRATCH/bad.xlsx"
cp ../../tests/fixtures/spreadsheet-good.xlsx "$SCRATCH/good.xlsx"

B64=$(base64 -w0 "$SCRATCH/bad.xlsx")
BIND=$(curl -s -X POST "$ENG/api/submissions/$REF6/spreadsheet" -H "authorization: Bearer $MT6" -H 'content-type: application/json' -H "x-forwarded-for: 203.0.113.83" -d "{\"filename\":\"bad.xlsx\",\"content_base64\":\"$B64\"}")
PERSISTED=$(echo "$BIND" | jq_get "['persisted']")
OKFLAG=$(echo "$BIND" | jq_get "['spreadsheet']['ok']")
RELERRS=$(echo "$BIND" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(len(d["spreadsheet"]["relationships"]["errors"]))')
SHA=$(echo "$BIND" | jq_get "['spreadsheet']['source_sha256']" | head -c 12)
check "J1 upload binds durably (persisted)" "True" "$PERSISTED"
check "J2 cross-sheet errors detected (duplicate event, unknown admission ref, missing rights, undeclared venue)" "4" "$RELERRS"
check "J3 bound spreadsheet ok=false when errors exist" "False" "$OKFLAG"
check_ne "J4 source checksum recorded" "" "$SHA"
curl -s -X POST "$ENG/api/submissions/$REF6/save" -H "authorization: Bearer $MT6" -H 'content-type: application/json' -d '{"payload":{"contact":{"name":"Sheet Bot","email":"sheet@example.com"},"organization":{"name":"Sheet Promotions","kind":"promoter","city":"Harare","country":"ZW"},"event":{"series_name":"Sheet Tour"},"mediaLegal":{"rights_confirmation":true},"review":{"confirm_accuracy":true,"confirm_terms":true}}}' > /dev/null
SUB6=$(curl -s -X POST "$ENG/api/submissions/$REF6/submit" -H "authorization: Bearer $MT6" -H "x-forwarded-for: 203.0.113.83")
check "J5 upload with errors cannot pass submit (NEEDS_CORRECTION)" "NEEDS_CORRECTION" "$(echo "$SUB6" | jq_get "['status']")"
SHEET_ERR=$(echo "$SUB6" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(any(r["field"]=="spreadsheet" for r in d["validation"]["reasons"]))')
check "J6 the correction reason names the spreadsheet" "True" "$SHEET_ERR"
B64G=$(base64 -w0 "$SCRATCH/good.xlsx")
BIND2=$(curl -s -X POST "$ENG/api/submissions/$REF6/spreadsheet" -H "authorization: Bearer $MT6" -H 'content-type: application/json' -H "x-forwarded-for: 203.0.113.83" -d "{\"filename\":\"good.xlsx\",\"content_base64\":\"$B64G\"}")
OK2=$(echo "$BIND2" | jq_get "['spreadsheet']['ok']")
ROWS2=$(echo "$BIND2" | jq_get "['spreadsheet']['summary']['rows_read']")
check "J7 corrected re-upload is clean (ok=true)" "True" "$OK2"
check "J8 re-upload REPLACES (rows are the new file only, 7)" "7" "$ROWS2"
SUB7=$(curl -s -X POST "$ENG/api/submissions/$REF6/submit" -H "authorization: Bearer $MT6" -H "x-forwarded-for: 203.0.113.83")
check "J9 corrected bulk submission reaches UNDER_REVIEW" "UNDER_REVIEW" "$(echo "$SUB7" | jq_get "['status']")"
SUBID6=$(curl -s "$ENG/api/catalog/submissions?q=$REF6" -H "authorization: Bearer demo-staff" | REF6="$REF6" python3 -c 'import json,sys,os; subs=[s for s in json.load(sys.stdin)["submissions"] if s["reference"]==os.environ["REF6"]]; print(subs[0]["id"])')
SHEET_VISIBLE=$(curl -s "$ENG/api/catalog/submissions/$SUBID6" -H "authorization: Bearer demo-staff" | python3 -c '
import json,sys
d = json.load(sys.stdin)
sp = (d.get("submission") or {}).get("spreadsheet")
rels = (sp or {}).get("relationships") or {}
print(bool(sp and sp.get("rows") and len(sp["rows"]) == 7 and sp.get("source_sha256") and rels.get("checked")))')
check "J10 reviewer sees the persisted workbook rows + checksum" "True" "$SHEET_VISIBLE"
NORM=$(echo "$BIND2" | python3 -c 'import json,sys; d=json.load(sys.stdin); print("USD" in d["spreadsheet"]["summary"]["currencies"] and "ZAR" in d["spreadsheet"]["summary"]["currencies"])')
check "J11 currency normalization (usd→USD, rand→ZAR)" "True" "$NORM"
PREVIEW=$(curl -s -X POST "$ENG/api/submissions/upload" -H 'content-type: application/json' -H "x-forwarded-for: 203.0.113.83" -d "{\"filename\":\"good.xlsx\",\"content_base64\":\"$B64G\"}")
check "J12 unbound upload is validation-only (persisted=false)" "False" "$(echo "$PREVIEW" | jq_get "['persisted']")"

# --- K. public predicate ---
EVTS=$(curl -s "$ENG/api/events" | python3 -c 'import json,sys; raw=sys.stdin.read(); d=json.loads(raw) if raw.strip().startswith("[") else json.loads(raw).get("events",[]); print("CLEAN" if all("Battery" not in str(e) and "Sheet" not in str(e) for e in d) else "LEAK")')
check "K1 approved submissions never surface in /api/events" "CLEAN" "$EVTS"

# --- L. audit trail ---
AUDIT=$(curl -s "$ENG/api/catalog/submissions/audit" -H "authorization: Bearer demo-staff")
L1=$(echo "$AUDIT" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(any("APPROVED_FOR_PUBLICATION" in str(e.get("to_status") or e.get("note","")) for e in d["events"]))')
check "L1 audit feed records the approval" "True" "$L1"
L2=$(echo "$AUDIT" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(len(d["events"]) >= 10)')
check "L2 audit feed is a full trail (≥10 events)" "True" "$L2"
RESEND=$(curl -s -X POST "$ENG/api/submissions/$REF6/resend-verification" -H "authorization: Bearer $MT6" 2>/dev/null; true)
check "M2 resend never returns a raw token (already-verified path errors, no token field)" "" "$(echo "$RESEND" | jq_get "['verify_token']")"

say "==== battery result: $PASS PASS · $FAIL FAIL ===="
if [ "$FAIL" -gt 0 ]; then say "VERDICT: RED"; exit 1; fi
say "VERDICT: GREEN"
