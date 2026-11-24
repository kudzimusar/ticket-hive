# G1 counsel kickoff — handoff bundle

**Status:** READY FOR KICKOFF · staged 2026-11-21 · audit input refreshed **2026-11-24** (pre-Phase-0 opening pass) · Build side → Counsel
**Gate:** G1 — Legal & clean-room (master plan view 24) · closes W5–6 (Jan 4–17, 2027)
**Kickoff window:** W1–2 (Dec 1–14, 2026) — founder action

---

## 1. What G1 requires (the exit evidence)

Per the master plan (view 24) and the blueprint day-90 exit gate (view 46),
G1 closes on **three deliverables, all counsel-owned**:

| # | Deliverable | Input in this bundle | Status |
|---|---|---|---|
| 1 | **Clean-room program approval** | Repo hygiene audit (**PASS, 2026-11-24 refresh** — 488-file tree, the full runway delta classified; supersedes the 11-20 file) + tree policy | Awaiting review |
| 2 | **Teardown target matrix sign-off** | Draft matrix (this bundle, §3) | Awaiting sign-off |
| 3 | **Pass FTO memo** | FTO review item (matrix §5) — rotating entry codes | Awaiting analysis |

Adjacent but separate (PSP workstream, CTO-owned): the four PSP agreement
packs (`platform/ops/psp-agreements/`) target **legal review by Dec 18,
2026** — same counsel engagement if scope allows.

## 2. Bundle contents

| Document | Path | What it is |
|---|---|---|
| Repo hygiene audit (**current**) | `platform/ops/clean-room/audit-2026-11-24.md` | Full-tree R5 refresh: **488 files classified** (the 4-step runway + v2.4 + V6 delta), method reproducible, 4 findings (3 remediated in-pass, 1 discipline note), verdict PASS |
| Repo hygiene audit (first) | `platform/ops/clean-room/audit-2026-11-20.md` | The original 214-file baseline audit — retained in the evidence record; superseded by the 2026-11-24 refresh |
| Teardown target matrix | `platform/ops/clean-room/teardown-target-matrix.md` | The defined clean-room scope: what was studied vs. how it is re-expressed, prohibited classes, enforcement, sign-off block |
| **Pass FTO tech brief** | `platform/ops/clean-room/pass-fto-tech-brief.md` | The rotating-code construction documented for the FTO memo (deliverable 3): exact math from `pass/` source, claim-chart distinctions, WCAG contingency, source map — no Rust reading required |
| Governing rules | `RULES.md` | Founder directives R1–R7 (R5 = clean-room floor; R7 = plan-is-the-floor + proof rule, added 2026-11-21) |
| Master plan | `public/blueprint/tickethive-phase0-master-plan.html` | 25-view Phase 0 execution plan (view 24 = gates, view 46 = day-90 exit) |
| Venture blueprint | `public/blueprint/tickethive-venture-blueprint.html` | 51-view governing product doc (views 27–31 = the capability catalogs that define the floor) |
| PSP agreement packs | `platform/ops/psp-agreements/` | 4 packs (Paynow · Paystack · Stripe · PayPal) — legal review target Dec 18 |

## 3. Suggested engagement sequence

1. **Read the matrix first** (30 min): it defines the clean-room scope in one
   place — studied floor, re-expression map, prohibited classes.
2. **Spot-check the audit method** (§2 of the audit): every check is a
   reproducible command; counsel (or associate) can rerun any of them.
3. **Approve / condition the clean-room program** (deliverable 1).
4. **Sign or mark up the teardown matrix** (deliverable 2) — exceptions box
   provided.
5. **FTO analysis on the Pass design** (deliverable 3): one focused area —
   rotating entry codes. The construction, claim-chart distinctions and the
   contingency (WCAG paper fallback) are documented in the **Pass FTO tech
   brief** (`platform/ops/clean-room/pass-fto-tech-brief.md`) — written for
   legal review, source-mapped. Written memo filed to
   `platform/ops/clean-room/fto-memo-<date>.md`.
6. **PSP packs review** (adjacent): target Dec 18 so negotiation round 1
   (Jan 15) and countersignatures (Feb 1 / Feb 5) hold to the calendar.

## 4. What build side commits to

- No changes to the clean-room scope without re-audit (matrix §6).
- Any counsel exception lands as a written amendment to this bundle, same
  directory.
- The evidence vault (`platform/ops/reports/`) is the running record; the
  monthly gate review (automated, first fire Dec 1) reports against gates
  including G1.

## 5. Timeline anchor (why Dec 1–14 matters)

G1 sits first on the critical path: **G1 (counsel) → G2 (entities/banking) →
G3 signatures → day-90 gate**. A kickoff slip past mid-December compresses the
PSP legal review (Dec 18) and pushes G1 close past W5–6, which cascades into
the Feb banking window and the Mar 1 Sprint S1 start. The bundle is staged so
the first counsel meeting can be a working session, not a document request.
