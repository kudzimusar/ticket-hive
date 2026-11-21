# Task 2-b — Promoter console: Allocations & comp blocks (Sprint S3)

Agent: 2-b (promoter allocations UI)
Date: 2027-02 (S3 window)
Files changed (ONLY these two):
- `src/lib/engine.ts` — appended allocation API TypeScript interfaces (no existing exports modified)
- `src/components/promoter/promoter-console.tsx` — new "Allocations & comp blocks" section after the event catalog grid

## What was built

1. **engine.ts types** (appended after `DisplayPass`, before `fmtMinor`):
   `AllocationKind` (COMP | ARTIST | PROMO | HOLDBACK), `Allocation`, `TierPool`,
   `AllocationEventRef`, `AllocationSummary`, `AllocationsResponse`,
   `CreateAllocationResponse` (POST's `allocation` is a partial — typed as
   `Pick<Allocation, "id" | "event_id" | "tier_id" | "kind" | "qty" | "live" | "note">`,
   matching the engine's actual 201 body which omits released/created_by/created_at),
   `ReleaseAllocationResponse`.

2. **promoter-console.tsx** — new `<section aria-labelledby="pm-allocations-title">`
   (Card, dark-honey palette, font-outfit, native selects styled like the file's
   existing selects) placed AFTER the create-form/catalog grid. The existing S2
   create-event section and ≤1-min demo are untouched.
   - **Pool overview**: per-event group header (title, `house a/capacity allocated · pct`,
     amber `AlertTriangle` badge "Above the 5–10% parity band" when
     `house.allocated_pct > 10` — informational only) + tier table
     (Tier / Saleable / Allocated / Sold / Capacity, `overflow-x-auto`, sr-only caption).
   - **Block seats form**: event select (from loaded `events`), tier select fed by
     `GET /api/events/:slug` (role fan) with options "name — N seats saleable", kind
     select (COMP — complimentary / ARTIST — artist list / PROMO — promo/press /
     HOLDBACK — holdback), qty input (positive-integer validated client-side:
     `/^\d+$/` and >= 1), note input (maxLength 200). Submit "Block seats" →
     `POST /api/promoter/allocations`; on success refreshes the list and shows a
     green success line "N KIND seats blocked — {tier}: X saleable · Y allocated · Z% of house"
     (uses the response `tier_pool`). EngineError messages render verbatim in the
     existing red error styling (`border-[#E8505A]/40`, `text-[#F0A8AC]`).
   - **Event-detail cache**: `useRef<Map<eventId, EventDetail>>` so switching events
     doesn't refetch; a monotonically increasing `tierFetchSeq` ref discards stale
     responses if the user switches events mid-flight. After a block/release the
     affected tier's `remaining` in the cache (and the live picker, if that event is
     selected) is patched from the engine's returned `tier_pool` — no refetch needed.
   - **Open allocations list**: all allocations; live>0 rows show kind badge
     (per-kind accent: COMP honey, ARTIST green, PROMO neutral, HOLDBACK orange),
     "live/qty live", note, event/tier names (from summaries maps with events-list
     fallback), created date, and a Release button (`window.confirm`, releases ALL
     live seats via `POST /api/promoter/allocations/:id/release` with empty body).
     live=0 rows stay listed at `opacity-50` with muted border/bg and no button.
     List is `max-h-80 overflow-y-auto`.
   - **Empty state**: exact copy requested — "Hold back comp, artist and promo
     seats — removed from sale by the same zero-oversell guard, returnable any
     time. Comp issuance at the door lands in S7."
   - **Loading/error**: allocations load once on mount (separate useEffect, no
     polling); manual RefreshCw icon-button spins while loading; load errors,
     tier-fetch errors, block errors and release errors all surface in the shared
     section-level error card (`role="alert"`); success line is `role="status"`.
     Release button disabled while any release is in flight, per-row Loader2.

## Verification

- `bun x tsc --noEmit -p tsconfig.json` → 0 errors (whole app, including my files).
- `bun run lint` → clean (no warnings/errors).
- dev.log recompiled both files with no errors (`✓ Compiled`).
- Engine probed directly on :3021 — `GET /api/promoter/allocations` returns
  `{"allocations":[],"summaries":[]}` today (fresh DB), so the empty state is the
  initial render; POST/release paths were verified against the engine source.

## Contract notes / ambiguities resolved

- Empty-state condition: the engine only emits `summaries` for events that HAVE
  allocation rows, so "no allocations exist" == `allocations.length === 0` (used as
  the empty-state gate).
- `GET /api/events/:slug` tier `remaining` IS the post-allocation saleable count
  (the engine's guarded decrement mutates `tiers.remaining`, and the public
  endpoint reads the same column), so option labels use `t.remaining` as "seats
  saleable".
- POST 201 `allocation` is a subset of the GET allocation (no
  released/created_by/created_at) — typed with `Pick<...>` rather than reusing
  `Allocation` to stay honest.
- Release "omit qty to release all live" implemented as `body: {}` (engine reads
  `body?.qty ?? live`); empty/absent body is also tolerated server-side.
- House pct displayed with `toFixed(1)` so "1.0% of house" matches the spec example
  (engine rounds to 1 decimal).

## Pointers for later agents

- Types live in `src/lib/engine.ts` under the "promoter allocations (S3)" banner.
- S7 door-list work should reuse `Allocation` / `TierPool` from engine.ts; the
  console's `eventDetailCache` ref pattern is the model for caching per-event
  fetches in client components.
