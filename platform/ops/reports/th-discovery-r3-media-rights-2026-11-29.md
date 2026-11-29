# TH-DISCOVERY-RELEVANCE-MAP-01-R3 — Media-Rights & Artwork Audit

**Date:** 29 November 2026
**Machine-readable matrix:** `platform/ops/reports/th-discovery-r3-media-rights-matrix-2026-11-29.csv` (also delivered in the report bundle)

---

## 1. The rule enforced (directive §8)

> Never place an unrelated generic photograph beneath a real artist, promoter or event name and present it as though it represents that event.

Finding a publicly visible logo does NOT establish permission to reuse or rehost it. **Missing rights fail closed** for public official-image display. AI-generated content is never described as authentic official media.

## 2. Audit of the pre-R3 state (the diagnosed defect)

Before this task, all 22 staged real events (real names — e.g. *Jacaranda Music Festival*, *Chibuku Super Cup final*, *Zimbabwe Agricultural Show*) carried synthetic category-level art (`/events/art-afrobeats.png`, `art-sports.png`, …) as their public `cover`. That is exactly the prohibited presentation: real event names over unrelated generic imagery. The pre-existing OCR-intake sheet already recorded the honest rights state for its rows (`asset_rights: "Not cleared"`, `publish_gate: "Blocked"`).

## 3. The R3 media architecture

- **Registry:** `event_media_assets` (schema v3.1) — the full §8.4 manifest: asset/event/edition/series/organizer/talent ids, asset type, official source URL, rights holder, permission reference, rights status, approved use, approved markets, expiry, file path, content hash, verification stamp, alt text, review status. Supports reassignment and revocation.
- **States:** `OFFICIAL_APPROVED` · `OFFICIAL_UNCLEARED` · `ORIGINAL_AI_CONCEPT` · `TEXT_ONLY` · `REJECTED`.
- **Public selection:** one fail-closed resolver (`resolvePublicPresentation`): renders an asset ONLY when rights_status = OFFICIAL_APPROVED **and** review_status = APPROVED **and** unexpired **and** market-scoped; everything else (no rows, uncleared, expired, in-review, AI concept, rejected) renders the **TEXT_ONLY** typographic identity card. DRILL/sandbox fixtures keep their TicketHive-owned art (they are not real external promoters); real registry-staged events NEVER inherit synthetic category art (acceptance T17).
- **Staff surface:** `GET /api/catalog/media-assets` (staff RBAC) — rights documentation never leaks publicly (T23).

## 4. Current asset inventory (live registry, post-staging)

| Category | Count | Basis |
|---|---:|---|
| Events with approved authentic artwork (OFFICIAL_APPROVED) | **0** | No third-party permission has been requested or granted — none is claimed |
| Authentic imagery identified but rights pending (OFFICIAL_UNCLEARED) | **0** registry rows | The master workbook carries no `poster_url` values for the staged events (column present, empty); OCR-intake "Not cleared" rows exist for EVT-0002/EVT-0014-class research and remain BLOCKED at the source |
| Events using text-only identity (TEXT_ONLY decision rows) | **22** | One APPROVED TEXT_ONLY manifest row per staged event, alt text recorded (`"<event> — typographic event identity card (no approved artwork)"`) |
| AI concepts prepared for private review (ORIGINAL_AI_CONCEPT) | **0** | Not required this pass; the Demo Studio's synthetic sector art remains clearly-labelled internal illustration |
| Artwork rejected (mismatch/rights) | **0** | Nothing was submitted for approval |
| Events still needing organizer-supplied branding | **22** | Every staged real event — asset-request action recorded per row in the CSV |

Asset ids: `med_<event-id>_text` (one per event); paths: none (text-led rendering); `last_verified_at`: the staging instant. Full matrix: the CSV (22 rows, columns per §13).

## 5. What renders publicly today (verified)

- Homepage, category, search, artist, venue, finished archive, map cards: **typographic identity cards** (category eyebrow + event name + city on the TicketHive dark palette) — screenshot evidence 01/03/05/07; live API check `T17 real events with generic art served: []`.
- Event detail heroes: text-led gradient hero when no approved artwork (screenshots 04/09).
- The private Demo Studio keeps its existing synthetic sector illustrations behind the disclosure banner, now carrying the directive's exact wording: **"Unofficial TicketsHive demonstration — no partnership implied."**

## 6. AI responsibilities honoured (§8.3)

AI use in this pass was limited to engineering assistance (code, tests, reports). No artist likenesses were generated; no festival logos were counterfeited; no third-party imagery was copied into the repository; no watermarks touched. The asset-research workflow (official-site investigation, permission tracking, OCR with human verification, alt text, quality checks) is scaffolded by the registry and the OCR-intake pipeline; executing per-event research requires Owner-authorized network research and rights requests — not attempted here.

## 7. Next actions (rights work)

1. Owner authorizes the artwork-request campaign; per-event asset-request lists derive from the CSV (`next_action` column).
2. For each organizer response with artwork + written permission: insert an OFFICIAL_APPROVED row (permission reference, markets, expiry, content hash) — the public card switches automatically.
3. Uncleared finds (public posters/logos identified during research): record as OFFICIAL_UNCLEARED with the official source URL — they stay invisible publicly until permission is documented.
