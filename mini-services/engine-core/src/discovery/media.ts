/**
 * TicketHive engine-core — rights-aware event media registry (asset manifest).
 * TH-DISCOVERY-RELEVANCE-MAP-01-R3 §8 (Issue #7, directive 2026-11-29).
 *
 * THE P0 RULE (directive §8, acceptance T16/T17): never place an unrelated
 * generic photograph beneath a real artist, promoter or event name. Finding
 * a publicly visible logo does NOT establish permission to reuse or rehost
 * it. Missing rights FAIL CLOSED for public official-image display.
 *
 * Asset hierarchy (§8.1, priority order):
 *   1. OFFICIAL_APPROVED  — actual official event poster/logo/photography
 *                           with verified permission for the intended use.
 *   2. OFFICIAL_UNCLEARED — authentic artwork identified at its official
 *                           source, permission NOT yet established: NEVER
 *                           rendered publicly; queued for a rights request.
 *   3. ORIGINAL_AI_CONCEPT — clearly labelled original TicketHive concept
 *                           art; PRIVATE non-official demonstration only,
 *                           never presented as official imagery (T18).
 *   4. TEXT_ONLY          — the honest public fallback: an elegant
 *                           typographic identity card built from confirmed
 *                           facts. This is the DEFAULT for real events with
 *                           no approved artwork — not a generic stock image.
 *   5. REJECTED           — mismatched or rights-blocked finds: never render.
 *
 * Registry rows carry the full §8.4 manifest: source URL, rights holder,
 * permission reference, approved use/markets, expiry, content hash, alt
 * text, review status — supporting reassignment and revocation.
 */

export type AssetRightsStatus =
  | "OFFICIAL_APPROVED"
  | "OFFICIAL_UNCLEARED"
  | "ORIGINAL_AI_CONCEPT"
  | "TEXT_ONLY"
  | "REJECTED";

export const ASSET_RIGHTS_STATUSES: readonly AssetRightsStatus[] = [
  "OFFICIAL_APPROVED",
  "OFFICIAL_UNCLEARED",
  "ORIGINAL_AI_CONCEPT",
  "TEXT_ONLY",
  "REJECTED",
];

export type AssetType = "POSTER" | "LOGO" | "PHOTOGRAPHY" | "HERO" | "CONCEPT_ART";

export type ReviewStatus = "PENDING" | "IN_REVIEW" | "APPROVED" | "REJECTED";

/** The machine-readable §8.4 manifest row (SQL table event_media_assets;
 * created additively in db.ts — see ensureDiscoveryColumns). */
export interface MediaAssetRow {
  asset_id: string;
  event_id: string | null; // engine events.id (when bound to the live storefront)
  edition_id: string | null; // registry event_editions_staged.id
  series_external_id: string | null; // registry EVT-* (stable across restages)
  organizer_id: string | null; // registry crm_organizations.id
  talent_id: string | null; // registry catalog_talent.id (expanded workbook)
  asset_type: AssetType;
  official_source_url: string | null;
  rights_holder: string | null;
  permission_reference: string | null;
  rights_status: AssetRightsStatus;
  approved_use: string | null; // e.g. 'PUBLIC_EVENT_CARD,FINISHED_ARCHIVE'
  approved_markets: string | null; // e.g. 'ZW,ZA'
  expires_at: string | null;
  file_path: string | null;
  content_sha256: string | null;
  last_verified_at: string | null;
  alt_text: string | null;
  review_status: ReviewStatus;
}

/** The public selection decision for one event — the ONLY way the client
 * learns which presentation an event card may use. */
export interface MediaPresentation {
  event_id: string;
  /** presentation mode for public surfaces */
  mode: "OFFICIAL_ASSET" | "TEXT_ONLY";
  /** file path when mode = OFFICIAL_ASSET (rights verified + unexpired) */
  file_path: string | null;
  alt_text: string | null;
  /** provenance shown to staff; never a public endorsement claim */
  rights_status: AssetRightsStatus;
}

/** Markers for explicitly unofficial private-demo surfaces (§8.5). */
export const UNOFFICIAL_DEMO_BANNER =
  "Unofficial TicketsHive demonstration — no partnership implied";

/**
 * FAIL-CLOSED public presentation resolver (§8.4: "Missing rights must fail
 * closed for public official-image display"). Rules, in order:
 *   1. no asset rows → TEXT_ONLY (the honest default for real events);
 *   2. expired OFFICIAL_APPROVED → TEXT_ONLY (revocable permission);
 *   3. OFFICIAL_APPROVED with review_status APPROVED and unexpired window
 *      → the asset renders (its approved_use/market scope checked by the
 *      caller for market-specific surfaces);
 *   4. OFFICIAL_UNCLEARED / ORIGINAL_AI_CONCEPT / REJECTED → TEXT_ONLY on
 *      every PUBLIC surface (concepts live only inside the private Demo
 *      Studio, which reads the registry directly, not through this gate).
 */
export function resolvePublicPresentation(
  event_id: string,
  assets: MediaAssetRow[],
  nowMs: number,
  market?: string | null,
): MediaPresentation {
  const rows = assets.filter((a) => a.event_id === event_id);
  if (rows.length === 0) {
    return { event_id, mode: "TEXT_ONLY", file_path: null, alt_text: null, rights_status: "TEXT_ONLY" };
  }
  // priority: approved official poster > logo > photography > hero
  const TYPE_PRIORITY: AssetType[] = ["POSTER", "LOGO", "PHOTOGRAPHY", "HERO"];
  const usable = rows
    .filter((a) => a.rights_status === "OFFICIAL_APPROVED" && a.review_status === "APPROVED")
    .filter((a) => !a.expires_at || Date.parse(a.expires_at) > nowMs)
    .filter((a) => !market || !a.approved_markets || a.approved_markets.split(",").map((s) => s.trim()).includes(market))
    .sort((a, b) => TYPE_PRIORITY.indexOf(a.asset_type) - TYPE_PRIORITY.indexOf(b.asset_type));
  const best = usable[0];
  if (!best) {
    const fallback = rows[0];
    return {
      event_id,
      mode: "TEXT_ONLY",
      file_path: null,
      alt_text: null,
      rights_status: fallback.rights_status === "ORIGINAL_AI_CONCEPT" ? "ORIGINAL_AI_CONCEPT" : fallback.rights_status,
    };
  }
  return {
    event_id,
    mode: "OFFICIAL_ASSET",
    file_path: best.file_path,
    alt_text: best.alt_text,
    rights_status: best.rights_status,
  };
}

/** SQL for the additive media-registry migration (db.ts guard-runs this). */
export const MEDIA_ASSETS_DDL = `
CREATE TABLE IF NOT EXISTS event_media_assets (
  asset_id TEXT PRIMARY KEY,
  event_id TEXT,
  edition_id TEXT,
  series_external_id TEXT,
  organizer_id TEXT,
  talent_id TEXT,
  asset_type TEXT CHECK (asset_type IN ('POSTER','LOGO','PHOTOGRAPHY','HERO','CONCEPT_ART')),
  official_source_url TEXT,
  rights_holder TEXT,
  permission_reference TEXT,
  rights_status TEXT CHECK (rights_status IN ('OFFICIAL_APPROVED','OFFICIAL_UNCLEARED','ORIGINAL_AI_CONCEPT','TEXT_ONLY','REJECTED')),
  approved_use TEXT,
  approved_markets TEXT,
  expires_at TEXT,
  file_path TEXT,
  content_sha256 TEXT,
  last_verified_at TEXT,
  alt_text TEXT,
  review_status TEXT CHECK (review_status IN ('PENDING','IN_REVIEW','APPROVED','REJECTED'))
);
CREATE INDEX IF NOT EXISTS idx_mediaassets_event ON event_media_assets (event_id);
CREATE INDEX IF NOT EXISTS idx_mediaassets_series ON event_media_assets (series_external_id);
CREATE INDEX IF NOT EXISTS idx_mediaassets_status ON event_media_assets (rights_status);
`;
