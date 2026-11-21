# -*- coding: utf-8 -*-
"""Build tickethive-phase1-master-plan.html from the Phase 0 shell + new view data."""
import json, re, sys

sys.path.insert(0, '/home/z/my-project/.build')
from phase1_views_data import VIEWS

SRC = '/home/z/my-project/public/blueprint/tickethive-phase0-master-plan.html'
DST = '/home/z/my-project/public/blueprint/tickethive-phase1-master-plan.html'

# ---- validate data -------------------------------------------------------
required = {'group', 'tag', 'title', 'subtitle', 'stats', 'content', 'decision', 'sources', 'n'}
for i, v in enumerate(VIEWS):
    missing = required - set(v.keys())
    if missing:
        raise SystemExit(f"View {i+1} missing keys: {missing}")
    if len(v['stats']) != 4:
        raise SystemExit(f"View {i+1} has {len(v['stats'])} stats (expected 4)")
    if '<span">' in v['content']:
        raise SystemExit(f"View {i+1} has malformed span tag")
print(f"Validated {len(VIEWS)} views OK")

with open(SRC, encoding='utf-8') as f:
    html = f.read()

# ---- extract the PLAN_PAGES array span ------------------------------------
def array_span(html, marker):
    idx = html.find(marker)
    if idx < 0:
        raise SystemExit(f"marker not found: {marker}")
    br = html.find('[', idx)
    depth = 0; in_str = False; esc = False
    for i in range(br, len(html)):
        c = html[i]
        if in_str:
            if esc: esc = False
            elif c == '\\': esc = True
            elif c == '"': in_str = False
        else:
            if c == '"': in_str = True
            elif c == '[': depth += 1
            elif c == ']':
                depth -= 1
                if depth == 0:
                    return br, i + 1
    raise SystemExit("unbalanced array")

start, end = array_span(html, 'window.PLAN_PAGES')
new_pages = 'window.PLAN_PAGES=' + json.dumps(VIEWS, ensure_ascii=False, separators=(',', ':')) + ';'
html = html[:start] + new_pages[len('window.PLAN_PAGES='):-1] + html[end:]  # keep surrounding syntax

# keep PLAN_CHARTS as-is (same 5-year model — Y1 context chart in view 17)

# ---- branding replacements ------------------------------------------------
repl = [
    ('<title>TicketHive · Phase 0 Execution Master Plan</title>',
     '<title>TicketHive · Phase 1 Execution Master Plan</title>'),
    ('TicketHive: Phase 0 Execution Master Plan — 25 interactive views across four workstreams: rebased roadmap, MVP engineering spec, open-item dispositions and the rebased financial model.',
     'TicketHive: Phase 1 Execution Master Plan — 24 interactive views: the 30-week MVP calendar on ZW + ZA, sprints S1–S8, the 53-row P1 capability floor, lighthouse events, settlement operations and the phase exit gates.'),
    ('<p class="brand-sub">Phase 0 execution master plan</p>',
     '<p class="brand-sub">Phase 1 execution master plan</p>'),
    ('EXECUTION MASTER PLAN <span>/</span> PHASE 0',
     'EXECUTION MASTER PLAN <span>/</span> PHASE 1'),
    ('>Print 25</button>', '>Print 24</button>'),
    ('<strong>EXECUTION BASELINE • NOV 2026</strong><br>Governing sources: the 51-view Venture Blueprint and founder Rules R1–R6. Changes require founder sign-off.',
     '<strong>EXECUTION BASELINE • NOV 2026 · STAGED FOR PHASE 0 EXIT</strong><br>Governing sources: the 51-view Venture Blueprint, the Phase 0 Master Plan and founder Rules R1–R7. Activates Mar 1, 2027 when all eight gates pass or carry waivers. Changes require founder sign-off.'),
    ('TICKETHIVE • PHASE 0 • CONFIDENTIAL', 'TICKETHIVE • PHASE 1 • CONFIDENTIAL'),
    ("'Search 25 views, criteria, owners and decision gates'", "'Search 24 views, criteria, owners and decision gates'"),
    ('Type to search across all 25 views', 'Type to search across all 24 views'),
    # add a Phase 0 plan link next to the Blueprint link in the masthead
    ('<a href="tickethive-venture-blueprint.html" class="control primary">Blueprint ↗</a>',
     '<a href="tickethive-phase0-master-plan.html" class="control">Phase 0 plan ↗</a><a href="tickethive-venture-blueprint.html" class="control primary">Blueprint ↗</a>'),
]
count = 0
for old, new in repl:
    if old not in html:
        raise SystemExit(f"BRANDING STRING NOT FOUND: {old[:80]}")
    html = html.replace(old, new)
    count += 1
print(f"Applied {count} branding replacements")

with open(DST, 'w', encoding='utf-8') as f:
    f.write(html)
print(f"Wrote {DST} ({len(html)} bytes)")

# ---- self-check: re-extract and verify ------------------------------------
with open(DST, encoding='utf-8') as f:
    out = f.read()
s2, e2 = array_span(out, 'window.PLAN_PAGES')
data = json.loads(out[s2:e2])
print(f"Self-check: {len(data)} views round-trip OK; groups:")
seen = []
for v in data:
    if v['group'] not in seen:
        seen.append(v['group'])
print(' | '.join(seen))
# verify no phase-0 branding remnants
for bad in ['Phase 0 execution master plan', '/ PHASE 0<', 'Print 25', 'PHASE 0 • CONFIDENTIAL']:
    if bad in out:
        raise SystemExit(f"REMANT FOUND: {bad}")
print("No Phase 0 branding remnants. Build clean.")
