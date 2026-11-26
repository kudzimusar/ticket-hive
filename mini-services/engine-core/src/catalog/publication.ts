/**
 * TicketHive engine-core — publication visibility (the public-commerce gate).
 * TH-CATALOG-INGEST-UX-01-LR01-R2, task 2-a (Agent C — Engine Safety, RBAC
 * and Data-Lifecycle Specialist).
 *
 * Directive §7.2: "Public commerce visibility = explicitly authorized and
 * published" — enforced server-side at EVERY public consumer (event list and
 * search, event detail, seat maps, pricing, order creation, holds, checkout,
 * partner/MCP discovery, channels feeds, resale marketplace listings).
 *
 * Two axes, never conflated (directive §6-C: "Separate publication visibility
 * from sales state"):
 *  - PUBLICATION axis (this module): events.publication_status ∈
 *    PUBLISHED | UNPUBLISHED | STAGED — the research→commerce gate;
 *  - SALE axis (existing, untouched): events.status ∈ ON_SALE / SOLD_OUT /
 *    CANCELLED / DRILL — operational sale state.
 *
 * The predicate preserves the existing DRILL fixture exclusion inside the
 * same expression, so published non-DRILL events behave EXACTLY as before
 * (zero-delisting compatibility rule below), while anything else — STAGED,
 * UNPUBLISHED, DRILL, or NULL (fail-closed) — is invisible to every public
 * consumer and to commerce entry points.
 *
 * Catalog-imported records NEVER enter the events table in this task (the
 * registry stays adjacent, schema.ts), so no staged row can reach this
 * predicate; it exists to make the publication axis explicit and to fail
 * closed for any future writer that forgets to set it.
 */
import { db, now } from "../db";

export const PUBLICATION_STATUSES = ["PUBLISHED", "UNPUBLISHED", "STAGED"] as const;
export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

/**
 * Canonical SQL WHERE fragment for public event consumers. Use verbatim in
 * queries over `events` (optionally table-qualified). NULL publication_status
 * fails closed (NULL ≠ 'PUBLISHED'), and the existing status != 'DRILL'
 * fixture guard rides inside the same predicate.
 */
export const PUBLIC_EVENT_SQL = "publication_status = 'PUBLISHED' AND status != 'DRILL'";

/**
 * Canonical JS predicate — the single source of truth for row-level checks
 * after a row was fetched by slug/id. Mirrors PUBLIC_EVENT_SQL exactly.
 */
export function publicEventVisible(
  e: { status?: string | null; publication_status?: string | null } | null | undefined,
): boolean {
  if (!e) return false;
  return e.publication_status === "PUBLISHED" && e.status !== "DRILL";
}

/**
 * Additive migration of the publication axis onto `events`: the
 * publication_status column (guarded PRAGMA table_info add, NULLable with a
 * CHECK domain) and published_at (NULLable). NULLable-by-design so the
 * compatibility backfill below can drive the one-time transition and any
 * future writer that omits the column stays INVISIBLE (fail-closed) instead
 * of silently public.
 *
 * SQLite cannot attach a DEFAULT via a guarded ALTER in a way that would
 * make legacy rows safe, and a 'PUBLISHED' default would silently publish
 * future rows that forget to decide — NULL + backfill + explicit writer
 * values is the fail-closed choice.
 */
/**
 * REMEDIATION (review 5-a, HIGH-1/MEDIUM-2 — revised after full-battery
 * re-run): the COMMERCE-entry predicate. Three classes may transact:
 *  1. PUBLISHED, non-DRILL events — the public catalog (everyone);
 *  2. DRILL-status fixtures — the pre-existing SANDBOX rehearsal class:
 *     hidden from every public LIST since before R2 (status != 'DRILL' was
 *     the original discovery filter), but fully transactable for the drill
 *     rig's fan journeys. Restoring this class changes no public surface
 *     (lists keep excluding DRILL) and is required by D1–CD1/S6–S8/P2W1/
 *     P2G1/P2C1/P2M1/P2V1, whose fan actors legitimately rehearse against
 *     sandbox fixtures.
 *  3. The admin role — the authorized internal operator class (ops console,
 *     box office, the drill runner service identity).
 * Everything else — UNPUBLISHED/STAGED non-DRILL records, the R2 catalog
 * class — is fail-closed: no fan, promoter, staff or anonymous caller can
 * view details, price, order, hold, pay or group-checkout them (§7.2).
 */
export function commerceEventVisible(
  event: { status?: string | null; publication_status?: string | null } | null | undefined,
  user?: { role?: string } | null,
): boolean {
  if (!event) return false;
  if (event.status === "DRILL") return true;
  if (user?.role === "admin") return true;
  return publicEventVisible(event);
}

export function ensurePublicationColumns(): void {
  const cols = (db.query("PRAGMA table_info(events)").all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes("publication_status")) {
    db.exec("ALTER TABLE events ADD COLUMN publication_status TEXT CHECK (publication_status IN ('PUBLISHED','UNPUBLISHED','STAGED'))");
    console.log("[migrate] events.publication_status added (catalog R2 — the publication axis, fail-closed)");
  }
  if (!cols.includes("published_at")) {
    db.exec("ALTER TABLE events ADD COLUMN published_at TEXT");
    console.log("[migrate] events.published_at added (catalog R2)");
  }
}

/**
 * Directive §7.2 compatibility rule — do not delist accepted commerce:
 * every existing event row with sale status != 'DRILL' is backfilled to
 * PUBLISHED (the seeded authorized catalog, promoter-created events, and
 * anything with accepted commerce history all live on the non-DRILL sale
 * axis); DRILL fixtures are backfilled to UNPUBLISHED (they were already
 * excluded from every public consumer by the status filter — the predicate
 * keeps that exclusion, so their visibility is unchanged).
 *
 * Presence-guarded on `publication_status IS NULL`: fires at most once per
 * NULL row, is a no-op on every hot reload afterwards, and is safe to call
 * again at any time (db.ts boot, after a fresh seed, after a reseed).
 * Returns the transition counts for the migration log/report.
 */
export function backfillEventsPublication(): { published: number; unpublished: number } {
  const pending = (db
    .query("SELECT COUNT(*) AS c FROM events WHERE publication_status IS NULL")
    .get() as { c: number }).c;
  if (pending === 0) return { published: 0, unpublished: 0 };
  const stamp = now();
  db.run(
    `UPDATE events SET
       publication_status = CASE WHEN status != 'DRILL' THEN 'PUBLISHED' ELSE 'UNPUBLISHED' END,
       published_at = CASE WHEN status != 'DRILL' THEN ? ELSE NULL END
     WHERE publication_status IS NULL`,
    [stamp],
  );
  const published = (db
    .query("SELECT COUNT(*) AS c FROM events WHERE publication_status = 'PUBLISHED' AND published_at = ?")
    .get(stamp) as { c: number }).c;
  const unpublished = (db
    .query("SELECT COUNT(*) AS c FROM events WHERE publication_status = 'UNPUBLISHED'")
    .get() as { c: number }).c;
  console.log(
    `[migrate] publication backfill (directive 7.2 compatibility rule): ${published} event(s) → PUBLISHED, ${unpublished} DRILL fixture event(s) → UNPUBLISHED — zero delisting of accepted commerce`,
  );
  return { published, unpublished };
}

/** Full guarded migration of the publication axis (columns + compatibility
 * backfill). Called from db.ts at boot, after the catalog registry schema. */
export function ensureCatalogPublication(): void {
  ensurePublicationColumns();
  backfillEventsPublication();
}
