/**
 * TicketHive engine-core — the Phase 0 reference service (Track A).
 *
 * Executable implementation of the Rust domain rules (platform/ crates):
 * order state machine (view 12), atomic holds + TTL reclaim + waiting room
 * (views 9/14), all-in pricing (views 12/21), four payment rails with signed
 * webhooks + dedup (view 11), REA ledger with journal replay + invariants
 * (view 10/16), TicketHive Pass rotation + offline gate ops (view 13), RBAC
 * matrix (view 14 S1) and three-way reconciliation (view 11).
 *
 * Port 3021. Reached through the gateway: /api/...?XTransformPort=3021.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { db, inventoryIntegrity, now, PORT } from "./db";
import { noteRequestSocket, requestSocket } from "./client-ip";
// TH-CATALOG-INGEST-UX-01-LR01-R2 (task 2-a, Agent C): the canonical
// publication-visibility predicate (directive §7.2) — every public event
// consumer below asserts it server-side.
import { PUBLIC_EVENT_SQL, commerceEventVisible, backfillEventsPublication } from "./catalog/publication";
// R3 discovery modules (TH-DISCOVERY-RELEVANCE-MAP-01): lifecycle, ranking,
// map contracts and the fail-closed media resolver — server-authoritative.
import { classifyEventRow, classifyLifecycle, finishedSortKey, LIFECYCLE_LABELS, PUBLIC_LIFECYCLES, type PublicLifecycle } from "./discovery/lifecycle";
import { rankUpcoming, dataCompletenessOf, DEFAULT_RANK_WEIGHTS } from "./discovery/ranking";
import { buildMapPayload, type MapMode } from "./discovery/geo";
import { resolvePublicPresentation, ASSET_RIGHTS_STATUSES } from "./discovery/media";
import { seed, seedIfEmpty } from "./seed";
import { authenticate, checkRole, DEMO_TOKENS_ENABLED, TH_ENV } from "./auth";
import { quote, railsForMarket, fromPriceMinor, formatMinor, type RailId } from "./pricing";
import { appendEvent, checkInvariants, reconcile, reconcileDay, reconDays, fileReconRun, replay, splitsExactness } from "./ledger";
import { issueRefund, sandboxPay, handleWebhookInternal, signWebhook } from "./rails";
// TH-OSS-INTEGRATION-01-R2 W0: provider-mode seam (typed; "live" not
// representable — see provider-mode.ts). Surfaced read-only in /api/health.
import { PARTNER_WEBHOOK_PROVIDER, SEARCH_PROVIDER, MAIL_TRANSPORT, AI_PROVIDER, MAP_PROVIDER } from "./provider-mode";
import {
  displayCode, displayFor, gateScan, issueRights, revocationSnapshot, revokeRight, offlineExpiresAt,
} from "./pass";
import { adjudicateException, fieldBootstrap, fieldCloseout, fieldSync, FieldSyncError, verifyDeviceChain } from "./field";
import { CompsError, decideComp, doorList, listCompRequests, promoterPulse, requestComps } from "./comps";
import { SettlementError, settlementExactness, settlementSheet } from "./settlement";
import { posReceipt, posSale as posSaleCore, posShiftClose, posShiftOpen, posShiftStatus, PosError } from "./pos";
import { approvePayout, listPayouts, payoutMetrics, preparePayout, PayoutError } from "./payout";
import { checkOrderVelocity, fraudMetrics, fraudQueue, resolveReview } from "./fraud";
import { DRILL_CATALOG, runDrill } from "./drills";
// v2.7 (floor row 8): seat-level pick — the seats layer of the ONE order
// state machine (interactive seat maps, seat-carrying rights)
import { eventIsSeated, isSeatedTier, releaseSeats, seatConservation, seatMapForEvent, seedSeatsForEvent } from "./seats";
// P2-S1 (view 32): the ONE order state machine — the web routes and the
// conversational channels (channels.ts) share these exact functions.
import {
  admitQueue, createOrder, holdSeats, startPayment, orderView,
  HOLD_TTL_SECS, PAYMENT_TTL_SECS, WAITING_ROOM_THRESHOLD, PER_TOKEN_LIMIT,
} from "./order-core";
// P2-S1: the conversational surface — WhatsApp Cloud API + USSD on the same
// order path, behind the same signature-wall discipline.
import {
  verifyWhatsAppChallenge, receiveWhatsApp, simulateWhatsAppInbound, ussdTurn,
  redeemClaim, listSessions, transcript, channelMetrics,
} from "./channels";
// P2-S2: the resale marketplace surface (listing → capped-price sale →
// reissue) — one money path with the primary (same rails, same wall)
import {
  marketplaceFeed, myListings, listRight, cancelListing, reserveListing,
  quoteForListing, resaleMetrics, sweepResaleReservations,
} from "./resale";
// P2-S7 (floor row 54): promo codes + discounts — event-scoped instruments
// with real budgets, per-fan limits and an explicit funding party
import {
  createPromo, ensureDemoPromoCodes, listPromos, promoMetrics, PromoAdminError,
  validatePromo, promoPreview, releasePromoRedemptions, type PromoCheck,
} from "./promo";
// P2-S7 (floor row 23): split-pay group checkout — one order, one atomic
// hold, per-payer shares on their own rails; fail-closed until complete
import {
  createGroupOrder, groupMetrics, groupView, holdGroupSeats, payShare,
  shareById, shareView, sweepGroupWindows, backfillGroupHoldPlacedEvents,
  GROUP_MIN_QTY, GROUP_MAX_QTY, MAX_SHARES, GROUP_WINDOW_SECS,
} from "./group";
// Amendments 01 + 02 (2026-11-23, founder sign-off pending —
// platform/ops/blueprint-amendments/): the partner & platform API program
// (API keys + rate gates, OUTBOUND signed webhooks, the MCP endpoint, the
// public status surface) + corporate client administration (client
// accounts + NET-terms invoice orders on the one state machine).
import {
  createWebhookSubscription, emitPartnerEvent, gatePartnerKey, handleMcp,
  issuePartnerKey, listPartnerKeys, listWebhookDeliveries, listWebhookSubscriptions,
  partnerKeyUsage, partnerProgramStats, recordSinkDelivery, revokePartnerKey,
  toggleWebhookSubscription, verifyDelivery,
} from "./partners";
import {
  addClientNote, cancelCorporateInvoice, clientDetail, clientNotes, corporateMetrics,
  createClient, createCorporateOrder, ensureCorporateDemoData, listClients, listCorporateOrders,
  setClientStatus, settleCorporateInvoice, sweepCorporateInvoiceStatuses,
} from "./clients";
// Step 2 of 4 (2026-11-23): the runway surface — the phase/next-steps
// registry + the founder decision log, so "what phase are we / what's next /
// what's waiting on me" is queryable in-app and via API.
import { recordDecision, runwayState } from "./runway";
// Step 4 of 4 (2026-11-24): the W4 artifact machinery — one-click,
// evidence-filing generation for the four dated owner-side families
// (A-W4 baseline · A-W78 promotion · A-W910 credential+recon · A-W13 gate
// pack). Live engine data → dated markdown pack filed under
// platform/ops/reports/ → append-only artifact_runs row (schema v2.6).
import { latestArtifactRun, runArtifact } from "./artifacts";
// Floor row 30 (V6 memo §3, 2026-11-24): wallet passes web-first — the
// server-generated .pkpass + Save-to-Google-Wallet link + the Apple
// pass-update web-service contract, all from live engine data.
import {
  buildGoogleSaveLink, buildPkpass, changedSerials, registerWalletDevice,
  unregisterWalletDevice, verifyPassToken, walletStatus, WalletRefusal,
} from "./wallet";
// R4 (facts E13/E17/E18): fan accounts — real sessions, favorites, alerts,
// transfers. All logic lives in accounts.ts; these are the route skins.
import {
  addAlert, addFavorite, claimTransfer, createTransfer, fanAccountState,
  listAlerts, listFavorites, listTransfers, loginFan, logoutFan,
  registerFan, removeAlert, removeFavorite,
} from "./accounts";
import type { AuthUser } from "./auth";
// R5 (facts E15/E16 + E14): commerce + seller readiness — gift cards on a
// REAL liability model, VIP packages from real inventory, a deals hub backed
// by validated promos, seller payout-readiness endpoints. All logic lives in
// commerce.ts; these are the route skins (same posture as accounts.ts).
import {
  confirmSellerVerification, dealsFeed, ensureDemoGiftCards, ensureDemoVipPackages,
  giftCardBalance, giftCardLiabilityCheck, getSellerProfile, issueGiftCard,
  listVipPackages, myGiftCards, putSellerProfile, redeemGiftCard,
  requestSellerVerification, reserveVipPackage, vipPackageDetail,
} from "./commerce";
// R8/E19 (TM1-class): the venue layout editor — read/replace the venue-map
// JSON on a zero-engagement house; same artifact, same seeder, same tier
// semantics as the creation path (all logic lives in venue-editor.ts)
import { getVenueMap, putVenueMap, VenueEditorError } from "./venue-editor";
// R8/E19 (Account-Manager class): the per-client branded portal — portal
// sessions (client-scoped, in-handler auth), account-scoped purchase /
// upgrade / tickets / invoices on the SAME corporate machinery, and the
// admin-side portal code issue/revoke + brand accent (all logic in portal.ts)
import {
  endPortalSession, issuePortalCode, portalBrandCard, portalOrderDetail, portalOrders,
  portalOverview, portalProfile, portalPurchase, portalSession, portalSettleRequest,
  portalUpgrade, revokePortalCode, setClientBrandAccent, startPortalSession,
} from "./portal";

const anonUser: AuthUser = { id: "anon", email: "", name: "anonymous", role: "fan" };

/* ---------------- helpers ---------------- */

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

const err = (code: string, message: string, status: number, extra: Record<string, unknown> = {}) =>
  json({ error: code, message, ...extra }, status);

interface Ctx {
  url: URL;
  req: Request;
  body: any;
  user: ReturnType<typeof authenticate>;
  routeKey: string;
  params: Record<string, string>;
  /** LR05 (S03): the DIRECT peer address (socket IP) — the identity the
   * trusted-proxy rule keys on (see src/rate-limit.ts clientIp). */
  ip: string;
  /** Socket address the server observed for THIS request (Bun
   * server.requestIP), or null — LR03 §3 trusted-proxy identity. */
  remoteAddr: string | null;}

function publicEvent(row: any) {
  const tiers = db
    .query("SELECT * FROM tiers WHERE event_id = ? ORDER BY price_minor")
    .all(row.id) as { id: string; name: string; price_minor: number; remaining: number; zone_id: string; per_order_limit: number }[];
  const cheapest = tiers[0];
  const from = cheapest ? fromPriceMinor(row.market, cheapest.price_minor) : null;
  /* R3 discovery axis (TH-DISCOVERY-RELEVANCE-MAP-01): lifecycle + admission
   * + geo + verified-end ride every public payload so every surface agrees.
   * The classification is server-authoritative (never the viewer locale). */
  const lc = classifyEventRow(row, Date.now());
  /* Media rights (§8): the public cover is chosen by the fail-closed
   * resolver — an event with no APPROVED asset renders TEXT_ONLY (cover
   * nulled here; the client draws the typographic card). The raw row.cover
   * (synthetic demo art) is NOT served for rights-uncleared real events. */
  const media = publicMediaFor(row);
  return {
    id: row.id, slug: row.slug, title: row.title, category: row.category, city: row.city,
    country: row.country, market: row.market, venue: row.venue, starts_at: row.starts_at,
    organizer: row.organizer, cover: media.cover, description: row.description, currency: row.currency,
    transfer_enabled: !!row.transfer_enabled, status: row.status,
    // R3 fields (additive; nulls stay null — unknown stays unknown)
    lifecycle: lc.lifecycle,
    ends_at: row.ends_at ?? null,
    admission_kind: row.admission_kind ?? "UNKNOWN",
    date_precision: row.date_precision ?? null,
    series_external_id: row.series_external_id ?? null,
    /** verified announcement instant — powers the honest "Just announced"
     * order (never ID prefixes); null = not stated */
    announced_at: row.announced_at ?? null,
    geo: typeof row.latitude === "number" && typeof row.longitude === "number"
      ? { latitude: row.latitude, longitude: row.longitude, precision: row.geo_precision ?? "UNKNOWN" }
      : null,
    media_mode: media.mode,
    tiers: tiers.map((t) => ({
      id: t.id, name: t.name, zone_id: t.zone_id, price_minor: t.price_minor,
      remaining: t.remaining, per_order_limit: t.per_order_limit,
    })),
    from_price: from ? { total_minor: from.total, rail: from.rail, ccy: row.currency } : null,
  };
}

/**
 * R3 media gate (§8.4 fail-closed): resolve the public presentation for an
 * events row through the media registry. Rules:
 *  - an OFFICIAL_APPROVED, review-APPROVED, unexpired asset wins → its path;
 *  - anything else (no rows, uncleared, rejected, AI concept) → TEXT_ONLY.
 * EXEMPTION (documented): DRILL/sandbox fixtures keep their synthetic art —
 * they are TicketHive-owned demo events, not real external promoters, and
 * the drill rig asserts their covers. Real (non-DRILL) events with a
 * series_external_id (registry-staged real events) NEVER inherit synthetic
 * category art (acceptance T17).
 */
function publicMediaFor(row: any): { mode: "OFFICIAL_ASSET" | "TEXT_ONLY"; cover: string | null } {
  if (row.status === "DRILL") return { mode: "OFFICIAL_ASSET", cover: row.cover ?? null };
  const assets = db
    .query("SELECT * FROM event_media_assets WHERE event_id = ?")
    .all(row.id) as any[];
  const pres = resolvePublicPresentation(row.id, assets as any, Date.now(), row.market ?? null);
  if (pres.mode === "OFFICIAL_ASSET" && pres.file_path) {
    return { mode: "OFFICIAL_ASSET", cover: pres.file_path };
  }
  // Real registry-staged event: generic category art is NOT authentic media.
  if (row.series_external_id) return { mode: "TEXT_ONLY", cover: null };
  // Legacy seed events without series linkage (synthetic TicketHive-owned
  // fixtures predating the registry): keep their original art.
  return { mode: "TEXT_ONLY", cover: row.cover ?? null };
}

/* ---------------- background jobs ---------------- */

/** TTL reclaim sweep — fires exactly once per hold (view 10). P2-S7: an
 * expiring order also releases its promo code's held budget slot (the hold
 * pattern for codes — a dead order must not keep spending a code). */
function sweepExpired() {
  const expired = db
    .query("SELECT h.*, o.state AS order_state, o.kind AS order_kind FROM holds h JOIN orders o ON o.id = h.order_id WHERE h.state = 'ACTIVE' AND h.expires_at <= ?")
    .all(now()) as any[];
  for (const hold of expired) {
    const tx = db.transaction(() => {
      db.run("UPDATE holds SET state = 'EXPIRED' WHERE id = ?", [hold.id]);
      db.run("UPDATE tiers SET remaining = remaining + ? WHERE id = ?", [hold.qty, hold.tier_id]);
      releaseSeats(hold.id); // v2.7 (row 8): the claimed seats return to FREE with the counter
      appendEvent({ kind: "hold_expired", hold_id: hold.id, reason_code: "TTL", qty: hold.qty });
      if (hold.order_state === "HELD" || hold.order_state === "PAYMENT_PENDING") {
        db.run("UPDATE orders SET state = 'EXPIRED', updated_at = ? WHERE id = ?", [now(), hold.order_id]);
      }
      releasePromoRedemptions(hold.order_id);
    });
    try {
      tx();
    } catch (e) {
      console.error("[sweep] error", e);
    }
  }
}

/** Sold-out sweep: an event closes its waiting room only when the house is
 * TRULY empty — zero saleable remaining AND zero ACTIVE holds (S3: holds can
 * expire and return seats, so a fully-held house keeps its queue waiting for
 * possible returns; the queue closes when nothing can come back). Smart Queue
 * class: the queue closes when the house is empty, not merely held. */
function sweepSoldOutQueues() {
  const rows = db
    .query(`
      SELECT e.id AS event_id FROM events e
      WHERE EXISTS (SELECT 1 FROM queue_tickets qt JOIN orders o ON o.id = qt.order_id
                    WHERE qt.state = 'WAITING' AND o.event_id = e.id)
        AND (SELECT COALESCE(SUM(t.remaining), 0) FROM tiers t WHERE t.event_id = e.id) = 0
        AND NOT EXISTS (SELECT 1 FROM holds h WHERE h.event_id = e.id AND h.state = 'ACTIVE')
    `)
    .all() as { event_id: string }[];
  for (const r of rows) {
    const res = db.run(
      `UPDATE queue_tickets SET state = 'CANCELLED', admitted_at = ?
       WHERE state = 'WAITING' AND order_id IN (SELECT id FROM orders WHERE event_id = ?)`,
      [now(), r.event_id],
    );
    if (res.changes > 0) {
      // Operational state, not financial — deliberately NOT a ledger event
      // (R3: the journal is the financial authority; queue state is ops).
      console.log(`[queue] event ${r.event_id} sold out — ${res.changes} waiting tickets cancelled`);
    }
  }
}

/** Daily three-way recon job (S5, view 11 RECONCILE — the teardown Catalog
 * IV floor row: "three-way daily reconciliation per rail/currency"). On
 * every tick it files any COMPLETED settlement day that has activity but no
 * recon_runs row yet — idempotent across restarts, fires at UTC midnight,
 * files missed days after downtime, and never touches the current day (the
 * admin endpoint files on demand; the job owns only completed days). */
function fileDailyRecon() {
  const today = now().slice(0, 10);
  for (const day of reconDays()) {
    if (day >= today) continue;
    if (db.query("SELECT 1 FROM recon_runs WHERE day = ? LIMIT 1").get(day)) continue;
    const run = fileReconRun(day, "job");
    console.log(`[recon] daily job filed ${day}: ${run.ok ? "ok — zero discrepancies" : run.discrepancies.join("; ")}`);
  }
}

/** Liveness proof for the 1s background jobs (TTL sweep · sold-out sweep ·
 * admission · daily recon) — surfaced via /api/ops/stats so harnesses and
 * automations can assert the loop is alive before trusting a run (found
 * 2026-11-21: a bun --hot session can serve routes with a STALE job loop
 * after many hot reloads; clean restart required —
 * `bash platform/ops/gate-review/ensure-engine.sh restart`). */
const jobsHeartbeat = { ticks: 0, lastTickAt: Date.now() };

setInterval(() => {
  jobsHeartbeat.ticks++;
  jobsHeartbeat.lastTickAt = Date.now();
  try {
    sweepExpired();
    sweepSoldOutQueues();
    sweepResaleReservations();
    sweepGroupWindows(); // P2-S7: the split-pay collection windows (unwind on lapse)
    sweepCorporateInvoiceStatuses(); // amendment 02: name the VOID state on lapsed invoices
    admitQueue();
    fileDailyRecon();
  } catch (e) {
    console.error("[jobs]", e);
  }
}, 1000);

/* ---------------- routes ---------------- */

type Handler = (ctx: Ctx) => Promise<Response> | Response;

const routes: { method: string; path: string; pattern: RegExp; handler: Handler }[] = [];
function route(method: string, path: string, handler: Handler) {
  const pattern = new RegExp("^" + path.replace(/:[a-z_]+/g, "([^/]+)") + "$");
  routes.push({ method, path, pattern, handler });
}

/** Extract named params from a concrete path against a route template. */
function extractParams(pathTemplate: string, pathname: string): Record<string, string> {
  const templateParts = pathTemplate.split("/");
  const pathParts = pathname.split("/");
  const params: Record<string, string> = {};
  for (let i = 0; i < templateParts.length; i++) {
    if (templateParts[i].startsWith(":")) {
      params[templateParts[i].slice(1)] = decodeURIComponent(pathParts[i] ?? "");
    }
  }
  return params;
}

/* -- back-of-house sign-in (2026-11-25): the staff gate validates an access
 * token before any console surface renders (master plan view 14 S1 — auth +
 * RBAC roles fan / promoter / staff / admin). Public by design: it reveals
 * only the caller's own identity, never any platform data. */
route("GET", "/api/auth/whoami", ({ user }) => {
  if (!user) return err("UNAUTHORIZED", "invalid or missing access token", 401);
  // R4: the fan header state rides whoami now (favorites + alerts for the
  // signed-in fan; the {user} shape is unchanged for existing callers).
  const state = fanAccountState(user.id);
  return json({
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
    favorites: state.favorites,
    alerts: state.alerts,
  });
});

/* -- public discovery -- */

/* R3 (TH-DISCOVERY-RELEVANCE-MAP-01 §6): ONE shared discovery query with
 * server-authoritative lifecycle classification and the shared ranking
 * service. `lifecycle=upcoming` (default) NEVER contains past events (T01);
 * `lifecycle=finished` returns the verified archive; `lifecycle=all` is the
 * full classified set for profile/map surfaces. Sorts: recommended (the
 * ranked default), soonest, newest (verified announcement instant). */
function classifiedEvents(filter: { city?: string | null; category?: string | null; q?: string | null } = {}) {
  const rows = db.query(`SELECT * FROM events WHERE ${PUBLIC_EVENT_SQL}`).all() as any[];
  const nowMs = Date.now();
  let out = rows;
  if (filter.city) out = out.filter((r) => r.city === filter.city);
  if (filter.category) out = out.filter((r) => (CATEGORY_ALIAS_SERVER[r.category] ?? r.category) === (CATEGORY_ALIAS_SERVER[filter.category!] ?? filter.category));
  if (filter.q) {
    const needle = filter.q.toLowerCase();
    out = out.filter((r) => `${r.title} ${r.city} ${r.venue} ${r.organizer}`.toLowerCase().includes(needle));
  }
  return out.map((row) => ({ row, lc: classifyEventRow(row, nowMs), nowMs }));
}

/* server-side alias of the discovery kit's category normalization so
 * category filters agree with the UI vocabulary (gospel→faith, festival→festivals). */
const CATEGORY_ALIAS_SERVER: Record<string, string> = { gospel: "faith", festival: "festivals" };

route("GET", "/api/events", ({ url }) => {
  const city = url.searchParams.get("city");
  const category = url.searchParams.get("category");
  const q = url.searchParams.get("q")?.toLowerCase();
  const lifecycleParam = (url.searchParams.get("lifecycle") ?? "upcoming").toLowerCase();
  const sort = (url.searchParams.get("sort") ?? "recommended").toLowerCase();
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 100)));
  const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0));

  const classified = classifiedEvents({ city, category, q });
  let selected = classified;
  if (lifecycleParam === "upcoming") selected = classified.filter((c) => c.lc.inUpcomingFeed);
  else if (lifecycleParam === "finished") selected = classified.filter((c) => c.lc.inFinishedArchive);
  // "all": no filter — every classified row (profile surfaces)

  let ordered = selected;
  if (lifecycleParam === "finished") {
    // §5.2: most recently concluded first
    ordered = [...selected].sort((a, b) => finishedSortKey(b.row) - finishedSortKey(a.row));
  } else if (lifecycleParam === "upcoming") {
    if (sort === "soonest") {
      ordered = [...selected].sort((a, b) => Date.parse(a.row.starts_at) - Date.parse(b.row.starts_at));
    } else if (sort === "newest") {
      ordered = [...selected].sort((a, b) => (Date.parse(b.row.announced_at ?? b.row.starts_at) || 0) - (Date.parse(a.row.announced_at ?? a.row.starts_at) || 0));
    } else {
      // recommended: the ONE shared ranking service (windows + weights)
      const rankable = selected.map((c) => {
        const tiers = db.query("SELECT remaining FROM tiers WHERE event_id = ?").all(c.row.id) as { remaining: number }[];
        const totalRemaining = tiers.reduce((s, t) => s + t.remaining, 0);
        return {
          id: c.row.id,
          starts_at: c.row.starts_at,
          ends_at: c.row.ends_at ?? null,
          status: c.row.status,
          timezone_iana: c.row.timezone_iana ?? null,
          admission_kind: c.row.admission_kind ?? "UNKNOWN",
          totalRemaining,
          fromPriceMinor: null,
          demand: null, // no fabricated popularity — measured signals land via the demand ledger when authorized
          announcedAt: c.row.announced_at ?? null,
          dataCompleteness: dataCompletenessOf(c.row),
          row: c.row,
        };
      });
      const ranked = rankUpcoming(rankable, Date.now());
      ordered = ranked.map((r) => ({ row: (r.event as any).row, lc: null as any, nowMs: Date.now() }));
    }
  } else {
    ordered = [...selected].sort((a, b) => Date.parse(a.row.starts_at ?? "9999") - Date.parse(b.row.starts_at ?? "9999"));
  }

  const total = ordered.length;
  const page = ordered.slice(offset, offset + limit);
  const counts = {
    total_classified: classified.length,
    upcoming: classified.filter((c) => c.lc.inUpcomingFeed).length,
    finished: classified.filter((c) => c.lc.inFinishedArchive).length,
    needs_completion_review: classified.filter((c) => c.lc.needsCompletionReview).length,
    cancelled: classified.filter((c) => c.lc.lifecycle === "CANCELLED").length,
    date_not_announced: classified.filter((c) => c.lc.lifecycle === "DATE_NOT_ANNOUNCED").length,
    sold_out: classified.filter((c) => c.lc.lifecycle === "SOLD_OUT").length,
  };
  return json({
    events: page.map((c) => publicEvent(c.row)),
    count: page.length,
    total,
    offset,
    limit,
    lifecycle: lifecycleParam,
    counts,
  });
});

/* -- R3 §5.2: the FINISHED directory (facets: year, country, city, genre,
 * organizer; default sort = most recently concluded first) -- */
route("GET", "/api/events/finished", ({ url }) => {
  const year = url.searchParams.get("year");
  const country = url.searchParams.get("country");
  const city = url.searchParams.get("city");
  const genre = url.searchParams.get("genre");
  const organizer = url.searchParams.get("organizer");
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 60)));

  const classified = classifiedEvents({});
  const finished = classified
    .filter((c) => c.lc.inFinishedArchive)
    .filter((c) => (year ? (c.row.starts_at ?? "").startsWith(String(year)) : true))
    .filter((c) => (country ? c.row.country === country : true))
    .filter((c) => (city ? c.row.city === city : true))
    .filter((c) => (genre ? (CATEGORY_ALIAS_SERVER[c.row.category] ?? c.row.category) === genre : true))
    .filter((c) => (organizer ? c.row.organizer === organizer : true))
    .sort((a, b) => finishedSortKey(b.row) - finishedSortKey(a.row));

  const facet = (key: string) => {
    const m = new Map<string, number>();
    for (const c of classified.filter((x) => x.lc.inFinishedArchive)) {
      const v = key === "year" ? (c.row.starts_at ?? "").slice(0, 4) : key === "genre" ? (CATEGORY_ALIAS_SERVER[c.row.category] ?? c.row.category) : c.row[key];
      if (v) m.set(v, (m.get(v) ?? 0) + 1);
    }
    return [...m.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count);
  };

  const page = finished.slice(0, limit);
  return json({
    events: page.map((c) => publicEvent(c.row)),
    count: page.length,
    total: finished.length,
    facets: {
      year: facet("year"),
      country: facet("country"),
      city: facet("city"),
      genre: facet("genre"),
      organizer: facet("organizer"),
    },
  });
});

/* -- R3 §5.3: series editions — previous editions + the next VERIFIED
 * edition (never an invented future date, T07) -- */
route("GET", "/api/discovery/series/:extid", ({ params }) => {
  const externalId = params.extid;
  const rows = db.query("SELECT * FROM events WHERE series_external_id = ?").all(externalId) as any[];
  if (rows.length === 0) return err("NOT_FOUND", "series not found on the live catalog", 404);
  const nowMs = Date.now();
  const visible = rows.filter((r) => commerceEventVisible(r) || publicEventVisibleLocal(r));
  const classified = visible.map((row) => ({ row, lc: classifyEventRow(row, nowMs) }));
  const editions = classified
    .sort((a, b) => Date.parse(a.row.starts_at ?? "9999") - Date.parse(b.row.starts_at ?? "9999"))
    .map((c) => ({
      slug: c.row.slug,
      title: c.row.title,
      starts_at: c.row.starts_at,
      ends_at: c.row.ends_at ?? null,
      lifecycle: c.lc.lifecycle,
      city: c.row.city,
      venue: c.row.venue,
    }));
  const next = classified
    .filter((c) => c.lc.inUpcomingFeed)
    .sort((a, b) => Date.parse(a.row.starts_at) - Date.parse(b.row.starts_at))[0];
  const registrySeries = db.query("SELECT external_id, name, market_scope FROM event_series WHERE external_id = ?").get(externalId) as any;
  return json({
    series_external_id: externalId,
    name: registrySeries?.name ?? visible[0]?.title ?? externalId,
    market_scope: registrySeries?.market_scope ?? null,
    editions,
    previous_editions: editions.filter((e) => e.lifecycle === "FINISHED"),
    next_edition: next
      ? { slug: next.row.slug, title: next.row.title, starts_at: next.row.starts_at, lifecycle: next.lc.lifecycle }
      : null,
    next_date_status: next ? "ANNOUNCED" : "NOT_ANNOUNCED",
  });
});

function publicEventVisibleLocal(row: any): boolean {
  return row.publication_status === "PUBLISHED" && row.status !== "DRILL";
}

/* -- R3 §7: the geographic event map (modes: upcoming | finished | all;
 * exact parity accounting; the provider seam stays client-side) -- */
route("GET", "/api/discovery/map", ({ url }) => {
  const modeParam = (url.searchParams.get("mode") ?? "upcoming").toLowerCase();
  const mode: MapMode = modeParam === "finished" ? "FINISHED" : modeParam === "all" ? "ALL" : "UPCOMING";
  const city = url.searchParams.get("city");
  const category = url.searchParams.get("category");
  const q = url.searchParams.get("q")?.toLowerCase();

  const rows = db.query(`SELECT * FROM events WHERE ${PUBLIC_EVENT_SQL}`).all() as any[];
  let filtered = rows;
  if (city) filtered = filtered.filter((r) => r.city === city);
  if (category) filtered = filtered.filter((r) => (CATEGORY_ALIAS_SERVER[r.category] ?? r.category) === (CATEGORY_ALIAS_SERVER[category] ?? category));
  if (q) {
    const needle = q.toLowerCase();
    filtered = filtered.filter((r) => `${r.title} ${r.city} ${r.venue} ${r.organizer}`.toLowerCase().includes(needle));
  }
  const geoInput = filtered.map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    city: r.city,
    country: r.country,
    venue: r.venue,
    latitude: typeof r.latitude === "number" ? r.latitude : null,
    longitude: typeof r.longitude === "number" ? r.longitude : null,
    geo_precision: r.geo_precision ?? null,
    starts_at: r.starts_at,
    ends_at: r.ends_at ?? null,
    status: r.status,
    timezone_iana: r.timezone_iana ?? null,
    category: CATEGORY_ALIAS_SERVER[r.category] ?? r.category,
    organizer: r.organizer,
    admission_kind: r.admission_kind ?? null,
    fromPriceMinor: null,
    currency: r.currency,
  }));
  const payload = buildMapPayload(geoInput as any, mode, Date.now());
  return json(payload);
});

/* -- R3 §8.4: the media registry (STAFF-ONLY — rights documentation never
 * leaks publicly, acceptance T23; the central RBAC guard enforces the
 * staff floor via auth.ts REQUIRED_ROLE, default-deny admin) -- */
route("GET", "/api/catalog/media-assets", () => {
  const rows = db.query("SELECT * FROM event_media_assets ORDER BY rights_status, asset_id").all() as any[];
  const byStatus: Record<string, number> = {};
  for (const r of rows) byStatus[r.rights_status] = (byStatus[r.rights_status] ?? 0) + 1;
  return json({ assets: rows, total: rows.length, by_status: byStatus, statuses: ASSET_RIGHTS_STATUSES });
});

route("GET", "/api/events/:slug", ({ params }) => {
  const slug = params.slug;
  const row = db.query("SELECT * FROM events WHERE slug = ?").get(slug) as any;
  // task 2-a + remediation (5-a): unpublished/STAGED events are invisible at
  // the detail surface — same 404 as a missing slug, no existence oracle.
  // DRILL fixtures (the sandbox rehearsal class) remain viewable here exactly
  // as before R2; every public LIST keeps excluding them.
  if (!row || !commerceEventVisible(row)) return err("NOT_FOUND", "event not found", 404);
  const zones = db.query("SELECT * FROM zones WHERE event_id = ?").all(row.id) as any[];
  const evt = publicEvent(row);
  let venueMap: unknown = null;
  try {
    venueMap = row.venue_map_json ? JSON.parse(row.venue_map_json) : null;
  } catch {
    venueMap = null;
  }
  return json({
    ...evt,
    zones: zones.map((z) => ({ id: z.id, name: z.name })),
    venue_map: venueMap,
    seat_level: eventIsSeated(row.id), // v2.7 (row 8): tiers carry per-seat rows → the fan picks seats on the map
    rails: railsForMarket(row.market).map((r) => ({ id: r.id, label: r.label, method: r.method, capture: r.capture })),
  });
});

/* -- v2.7 (floor row 8): the LIVE seat map — structured JSON map data with
 * per-seat status, the fan-facing selection surface (and the drill's). -- */

route("GET", "/api/events/:slug/seats", ({ params }) => {
  const map = seatMapForEvent(params.slug);
  if (!map) return err("NOT_FOUND", "no seat-level map for this event", 404);
  return json(map);
});

/* -- captcha gate (view 12: hold is captcha-gated) -- */

route("GET", "/api/captcha", () => {
  const a = 2 + Math.floor(Math.random() * 9);
  const b = 1 + Math.floor(Math.random() * 9);
  const id = randomUUID();
  db.run("INSERT INTO captcha (id, answer, used, created_at) VALUES (?,?,0,?)", [id, String(a + b), now()]);
  return json({ captcha_id: id, question: `${a} + ${b} = ?` });
});

/* -- pricing -- */

route("POST", "/api/pricing/preview", ({ body, user }) => {
  const event = db.query("SELECT * FROM events WHERE slug = ? OR id = ?").get(body?.slug ?? body?.event_id, body?.slug ?? body?.event_id) as any;
  // task 2-a + remediation (5-a): pricing follows the same commerce predicate
  // as detail — public catalog + DRILL sandbox; staged/unpublished 404.
  if (!event || !commerceEventVisible(event)) return err("NOT_FOUND", "event not found", 404);
  const tier = db.query("SELECT * FROM tiers WHERE id = ? AND event_id = ?").get(body.tier_id, event.id) as any;
  if (!tier) return err("NOT_FOUND", "tier not found", 404);
  const railId = (body.rail ?? railsForMarket(event.market)[0].id) as RailId;
  const qty = Math.max(1, Math.min(10, Number(body.qty ?? 1)));
  // P2-S7: an optional promo_code prices the preview honestly — the full
  // battery (budget + window + scope; per-fan when signed in) runs before a
  // cent is shown, and the refusal names itself
  let basis: import("./pricing").PromoBasis | undefined;
  if (body?.promo_code) {
    const check = validatePromo(event.id, tier.price_minor, qty, String(body.promo_code), user?.id ?? null);
    if (!check.ok) return err(check.code, check.message, check.status);
    basis = check.value.basis;
  }
  const q = quote(event.market, railId, tier.price_minor, qty, basis);
  return json({ quote: q, rail: railId, formatted: { total: formatMinor(q.total, q.ccy) } });
});

/* -- orders & holds (fan journey state machine, view 12) -- */

route("POST", "/api/orders", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  // P2-S1 (view 32): the web surface renders the ONE order state machine
  // (order-core.ts) — the conversational channels call the same functions.
  // v2.7 (floor row 8): seat_ids rides from the web fan's map picks.
  const result = createOrder(user, {
    slug: body?.slug,
    tier_id: body?.tier_id,
    qty: body?.qty,
    device_token: body?.device_token,
    fingerprint: body?.fingerprint,
    promo_code: body?.promo_code ?? null,
    seat_ids: Array.isArray(body?.seat_ids) ? body.seat_ids.map((s: unknown) => String(s)) : undefined,
  });
  if (!result.ok) return err(result.code, result.message, result.status);
  if (result.queued) {
    return json({ queued: true, queue_ticket_id: result.queue_ticket_id, position: result.position, order_id: result.order_id, fraud_flagged: result.fraud_flagged }, 202);
  }
  return json({ queued: false, order: result.order, fraud_flagged: result.fraud_flagged }, 201);
});

route("GET", "/api/queue/:id", ({ params }) => {
  const id = params.id;
  const t = db
    .query(`SELECT qt.*, o.tier_id AS tier_id, o.qty AS qty, o.event_id AS event_id, e.slug AS event_slug, e.title AS event_title
            FROM queue_tickets qt JOIN orders o ON o.id = qt.order_id JOIN events e ON e.id = o.event_id
            WHERE qt.id = ?`)
    .get(id) as any;
  if (!t) return err("NOT_FOUND", "queue ticket not found", 404);
  const eventId = t.event_id ?? (db.query("SELECT event_id FROM orders WHERE id = ?").get(t.order_id) as any)?.event_id;
  let position: number | null = null;
  if (t.state === "WAITING") {
    // live lottery rank among this event's WAITING tickets (randomized entry) —
    // single-table indexed scan (state, lottery_key) via denormalized event_id
    position = 1 + (db
      .query("SELECT COUNT(*) AS c FROM queue_tickets WHERE state = 'WAITING' AND event_id = ? AND lottery_key < ?")
      .get(eventId, t.lottery_key) as { c: number }).c;
  }
  const waitingTotal = (db
    .query("SELECT COUNT(*) AS c FROM queue_tickets WHERE state = 'WAITING' AND event_id = ?")
    .get(eventId) as { c: number }).c;
  const tier = db.query("SELECT remaining FROM tiers WHERE id = ?").get(t.tier_id) as { remaining: number } | null;
  const activeHoldsTier = (db
    .query("SELECT COUNT(*) AS c FROM holds WHERE tier_id = ? AND state = 'ACTIVE'")
    .get(t.tier_id) as { c: number }).c;
  // fan-facing inventory hint: seats to try · all held (may return on TTL) · tier exhausted
  const inventoryStatus = !tier
    ? "tier_exhausted"
    : tier.remaining >= t.qty
      ? "tickets_available"
      : activeHoldsTier > 0 ? "all_tickets_held" : "tier_exhausted";
  return json({
    state: t.state,
    entry_number: t.position, // insertion ordinal (informational)
    position,                // live lottery rank (randomized entry)
    waiting_total: waitingTotal,
    order_id: t.order_id,
    admitted_at: t.admitted_at,
    event: { slug: t.event_slug, title: t.event_title },
    inventory_status: inventoryStatus,
  });
});

route("POST", "/api/holds", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  // LR05 (S06 F-1): the caller must own the order (staff/admin exempt) —
  // fan B can no longer hold/pay fan A's order through the route wall.
  const owner = db.query("SELECT fan_user_id FROM orders WHERE id = ?").get(body?.order_id) as { fan_user_id: string } | undefined;
  if (owner && owner.fan_user_id !== user.id && user.role !== "staff" && user.role !== "admin") {
    return err("ORDER_NOT_YOURS", "this order belongs to another fan", 403);
  }
  const result = holdSeats(user, {
    order_id: body?.order_id,
    captcha_id: body?.captcha_id,
    captcha_answer: body?.captcha_answer,
  });
  if (!result.ok) return err(result.code, result.message, result.status);
  return json({ order: result.order }, 201);
});

route("GET", "/api/orders/:id", ({ params }) => {
  const id = params.id;
  const view = orderView(id);
  if (!view) return err("NOT_FOUND", "order not found", 404);
  return json({ order: view });
});

/** Fan's order history (My passes + receipts). P2-S1: conversational orders
 * claimed on web/PWA (pass_claims) join the fan's own history — the claim is
 * the hand-off from a phone number to a fan account (floor row 32).
 * GA-scale hardening (found live in P2-S1 browser verification): the read is
 * BOUNDED — at replay volume a fan's history hit ~21k orders and the
 * response starved the fan surface; the 30 most recent own + 30 most recent
 * claimed orders return, with an honest truncation summary. */
route("GET", "/api/orders", ({ user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const own = db
    .query("SELECT id FROM orders WHERE fan_user_id = ? ORDER BY created_at DESC LIMIT 30")
    .all(user.id) as { id: string }[];
  const claimed = db
    .query("SELECT order_id FROM pass_claims WHERE claimed_by = ? AND state = 'CLAIMED' ORDER BY claimed_at DESC LIMIT 30")
    .all(user.id) as { order_id: string }[];
  const ownTotal = (db.query("SELECT COUNT(*) AS c FROM orders WHERE fan_user_id = ?").get(user.id) as { c: number }).c;
  const claimedTotal = (db.query("SELECT COUNT(*) AS c FROM pass_claims WHERE claimed_by = ? AND state = 'CLAIMED'").get(user.id) as { c: number }).c;
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const id of [...own.map((r) => r.id), ...claimed.map((r) => r.order_id)]) {
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return json({
    orders: ids.map((id) => orderView(id)).filter(Boolean),
    summary: {
      own_total: ownTotal,
      claimed_total: claimedTotal,
      returned: ids.length,
      truncated: ownTotal > own.length || claimedTotal > claimed.length,
    },
  });
});

/* -- payments (view 11) -- */

route("POST", "/api/payments/intents", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  // LR05 (S06 F-1): intent opening is order-owner-only (staff/admin exempt).
  const owner = db.query("SELECT fan_user_id FROM orders WHERE id = ?").get(body?.order_id) as { fan_user_id: string } | undefined;
  if (owner && owner.fan_user_id !== user.id && user.role !== "staff" && user.role !== "admin") {
    return err("ORDER_NOT_YOURS", "this order belongs to another fan", 403);
  }
  const rail = body?.rail as RailId;
  const result = startPayment(user, body?.order_id, rail);
  if (!result.ok) return err(result.code, result.message, result.status);
  return json({
    intent: {
      intent_id: result.intent.intent_id,
      provider_txn_id: result.intent.provider_txn_id,
      rail,
      amount_minor: result.intent.amount_minor,
      ccy: result.intent.ccy,
      capture_model: rail === "paynow" || rail === "mpesa" || rail === "momo" ? "redirect_poll" : "hosted_checkout",
      sandbox_url: `/sandbox/${result.intent.intent_id}`,
    },
    quote: result.quote,
    order: result.order,
  }, 201);
});

/** Sandbox PSP console: fan-side "Pay now" simulation. */
route("POST", "/api/sandbox/pay", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const intent = db.query("SELECT * FROM intents WHERE id = ? OR provider_txn_id = ?").get(body?.intent_id, body?.intent_id) as any;
  if (!intent) return err("NOT_FOUND", "intent not found", 404);
  // LR05 (S06 F-1): the payer must own the order behind the intent (staff/admin exempt).
  const owner = db.query("SELECT fan_user_id FROM orders WHERE id = ?").get(intent.order_id) as { fan_user_id: string } | undefined;
  if (owner && owner.fan_user_id !== user.id && user.role !== "staff" && user.role !== "admin") {
    return err("ORDER_NOT_YOURS", "this order belongs to another fan", 403);
  }
  if (intent.state !== "LIVE") return err("INVALID_STATE", `intent is ${intent.state}`, 409);
  const outcome = (body?.outcome ?? "approve") as "approve" | "decline" | "delayed" | "duplicate";
  const result = sandboxPay(intent.rail as RailId, intent, outcome);
  admitQueue(); // a capture consumed a hold — refill admission (event-driven pump)
  return json({ outcome, ...result, order: orderView(intent.order_id) });
});

/** Provider webhook endpoint — externally callable with signed payloads.
 * S4: the response carries the engine's disposition (captured / declined /
 * late_money_refunded / deduped) + the ENGINE-measured webhook→ISSUED
 * latency — the acceptance clock is the engine's, not the caller's. */
route("POST", "/api/webhooks/:rail", async ({ params, req, user }) => {
  void user;
  const rail = params.rail as RailId;
  if (!["paynow", "paystack", "stripe", "paypal", "ozow", "mpesa", "flutterwave", "paystack_ng", "momo"].includes(rail)) {
    return err("UNKNOWN_RAIL", "unknown rail", 404);
  }
  const headers = Object.fromEntries(req.headers.entries());
  const rawBody = await req.text();
  const result = handleWebhookInternal(rail, headers, rawBody);
  if (!result.received) return err("SIGNATURE_INVALID", result.error ?? "verification failed", 400);
  admitQueue(); // verified webhook may have captured a payment — refill admission
  return json({
    received: true,
    deduped: result.deduped,
    outcome: result.outcome ?? null,
    order_id: result.order_id ?? null,
    order_state: result.order_state ?? null,
    latency_ms: result.latency_ms ?? null,
    late_money: result.late_money ?? false,
  });
});

/* -- passes (view 13) -- */

route("GET", "/api/orders/:id/passes", ({ params }) => {
  const id = params.id;
  const order = orderView(id);
  if (!order) return err("NOT_FOUND", "order not found", 404);
  if (order.state !== "PAID_ISSUED") return err("NOT_ISSUED", `passes exist only at PAID_ISSUED (got ${order.state})`, 409);
  return json({ order_id: id, passes: order.passes.map((p: any) => ({ ...p, display: displayFor(p.right_id) })) });
});

route("GET", "/api/passes/:id/display", ({ params }) => {
  const id = params.id;
  const display = displayFor(id);
  if (!display) return err("NOT_FOUND", "pass not found", 404);
  return json(display);
});

route("POST", "/api/passes/:id/revoke", ({ params, body, user }) => {
  if (!user || user.role !== "admin") return err("FORBIDDEN", "admin required", 403);
  const id = params.id;
  const ok = revokeRight(id, body?.reason ?? "ops");
  return ok ? json({ revoked: id }) : err("NOT_FOUND", "active pass not found", 404);
});

/* -- wallet passes (floor row 30 — V6 memo §3: web-first, no store app in
 * the path; live-data generation, fail-closed on non-ACTIVE rights) -- */

route("GET", "/api/wallet/status", () => json(walletStatus()));

const pkpassResponse = (rightId: string) => {
  const p = buildPkpass(rightId);
  return new Response(new Uint8Array(p.bytes), {
    headers: {
      "content-type": "application/vnd.apple.pkpass",
      "content-disposition": `attachment; filename="tickethive-${rightId.slice(-8)}.pkpass"`,
      "content-length": String(p.bytes.length),
    },
  });
};

route("GET", "/api/passes/:id/wallet/apple", ({ params }) => {
  try {
    return pkpassResponse(params.id);
  } catch (e) {
    if (e instanceof WalletRefusal) return err(e.code, e.message, e.status);
    throw e;
  }
});

route("GET", "/api/passes/:id/wallet/google", ({ params }) => {
  try {
    const g = buildGoogleSaveLink(params.id);
    return json({
      url: g.url,
      expires_at: g.expiresAt,
      rehearsal: true,
      note: "ES256-signed save link on rehearsal material — production issuance lands with the V6 GO (issuer account owner-side)",
    });
  } catch (e) {
    if (e instanceof WalletRefusal) return err(e.code, e.message, e.status);
    throw e;
  }
});

/* Apple pass-update web service — the real contract (auth per-right via
 * the `ApplePass <token>` header, the deterministic KMS-derived token). */

route("POST", "/api/wallet/v1/devices/:device_id/registrations/:pass_type/:serial", async ({ params, req, body }) => {
  const serial = params.serial;
  if (!verifyPassToken(serial, req.headers.get("authorization"))) return err("UNAUTHORIZED", "ApplePass token invalid", 401);
  registerWalletDevice(params.device_id, params.pass_type, serial, body?.pushToken ? String(body.pushToken) : null);
  return json({ device_id: params.device_id, registered: serial }, 200);
});

route("GET", "/api/wallet/v1/devices/:device_id/registrations/:pass_type", ({ params, url, req }) => {
  const regs = db.query("SELECT right_id FROM wallet_registrations WHERE device_id = ?").all(params.device_id) as { right_id: string }[];
  const token = req.headers.get("authorization")?.replace(/^ApplePass\s+/i, "").trim() ?? "";
  const authed = regs.some((r) => verifyPassToken(r.right_id, `ApplePass ${token}`));
  if (!authed) return err("UNAUTHORIZED", "ApplePass token invalid", 401);
  const current = (url.searchParams.get("passesCurrent") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return json({ lastUpdated: now(), serialNumbers: changedSerials(params.device_id, current) });
});

route("DELETE", "/api/wallet/v1/devices/:device_id/registrations/:pass_type/:serial", ({ params, req }) => {
  if (!verifyPassToken(params.serial, req.headers.get("authorization"))) return err("UNAUTHORIZED", "ApplePass token invalid", 401);
  const removed = unregisterWalletDevice(params.device_id, params.serial);
  return json({ device_id: params.device_id, unregistered: params.serial, removed }, 200);
});

route("GET", "/api/wallet/v1/passes/:pass_type/:serial", ({ params, req }) => {
  if (!verifyPassToken(params.serial, req.headers.get("authorization"))) return err("UNAUTHORIZED", "ApplePass token invalid", 401);
  try {
    return pkpassResponse(params.serial);
  } catch (e) {
    if (e instanceof WalletRefusal) return err(e.code, e.message, e.status);
    throw e;
  }
});

/* -- conversational channels (P2-S1 — WhatsApp Cloud API + USSD, view 32) -- */

/** Meta webhook-verification handshake (onboarding GET). */
route("GET", "/api/channels/whatsapp/webhook", ({ url }) => {
  const r = verifyWhatsAppChallenge(url);
  return json(r.body, r.status);
});

/** The SIGNED inbound webhook — raw-byte signature verification per the
 * S4/S5 wall, wamid dedup, then the conversational core. Signature IS the
 * auth (same contract as the PSP webhooks; no bearer token by design). */
route("POST", "/api/channels/whatsapp/webhook", async ({ req }) => {
  const rawBody = await req.text();
  const headers = Object.fromEntries(req.headers.entries());
  const r = receiveWhatsApp(headers, rawBody);
  return json(r.body, r.status);
});

/** Sandbox phone: signs a Cloud-API-shaped payload and runs it through the
 * real webhook entry (the wall included) — the drill + the console use this
 * to play the fan's device (same role as the web sandbox PSP button). */
route("POST", "/api/channels/whatsapp/simulate", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const r = simulateWhatsAppInbound(String(body?.phone ?? "+263771234567"), String(body?.text ?? ""));
  return json(r.body, r.status);
});

/** USSD gateway turn (Econet/NetOne-shaped): the gateway key header is the
 * auth; the session id is the gateway's lifecycle. */
route("POST", "/api/channels/ussd", ({ body, req }) => {
  const r = ussdTurn(
    String(body?.session_id ?? body?.sessionId ?? ""),
    String(body?.phone ?? body?.phoneNumber ?? ""),
    String(body?.text ?? ""),
    req.headers.get("x-gateway-key") ?? "",
  );
  return json(r.body, r.status);
});

/** Claim-code redemption (web/PWA): binds a conversational order to the
 * claiming fan account; the phone that ordered must match (403 otherwise). */
route("POST", "/api/channels/claim", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const r = redeemClaim(user, String(body?.code ?? ""), String(body?.phone ?? ""));
  return json(r.body, r.status);
});

/** Ops: recent channel sessions (the console renders transcripts from these). */
route("GET", "/api/channels/sessions", ({ url }) => {
  const channel = url.searchParams.get("channel") ?? undefined;
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? 40)));
  return json({ sessions: listSessions(channel && ["whatsapp", "ussd"].includes(channel) ? channel : undefined, limit) });
});

route("GET", "/api/channels/session/:id", ({ params }) => {
  const t = transcript(params.id);
  if (!t) return err("NOT_FOUND", "session not found", 404);
  return json(t);
});

route("GET", "/api/channels/metrics", () => json(channelMetrics()));

/* -- resale marketplace (P2-S2 — capped-price, ledger-exact) -- */

/** The public marketplace feed: open LISTED listings, market/event filtered,
 * all-in "from" price on the ask, the seller's masked label, the chain. */
route("GET", "/api/resale/listings", ({ url, user }) => {
  const feed = marketplaceFeed({
    market: url.searchParams.get("market") ?? undefined,
    event_slug: url.searchParams.get("event") ?? undefined,
    viewerId: user?.id ?? null,
  });
  return json({ ...feed, policy: { cap_rule: "asking price capped at original face", note: "sellers may price below face; never above" } });
});

/** The seller's own listings (any state, most recent 50). */
route("GET", "/api/resale/my-listings", ({ user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  return json(myListings(user));
});

/** All-in quote for buying one listing on a rail (face = ask). */
route("POST", "/api/resale/quote", ({ body }) => {
  const r = quoteForListing(String(body?.listing_id ?? ""), body?.rail as RailId);
  if (!r.ok) return err(r.code, r.message, r.status);
  return json({ quote: r.value.quote, listing: r.value.listing, formatted: { total: formatMinor(r.value.quote.total, r.value.quote.ccy) } });
});

/** List one held pass at an asking price ≤ face (the capped-price offer). */
route("POST", "/api/resale/list", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const r = listRight(user, {
    right_id: String(body?.right_id ?? ""),
    ask_minor: Number(body?.ask_minor),
    device_token: body?.device_token,
  });
  if (!r.ok) return err(r.code, r.message, r.status);
  return json({ listing: r.value }, 201);
});

/** Delist (the pass re-admits at the gate the moment the listing lifts). */
route("POST", "/api/resale/listings/:id/cancel", ({ params, body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const r = cancelListing(user, params.id, body?.reason ? String(body.reason) : undefined);
  if (!r.ok) return err(r.code, r.message, r.status);
  return json({ listing: r.value });
});

/** Reserve a listing (captcha-gated, fraud-screened, atomic — the resale
 * hold). Returns the REAL resale order (state HELD) the intent path uses. */
route("POST", "/api/resale/listings/:id/reserve", ({ params, body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const r = reserveListing(user, {
    listing_id: params.id,
    captcha_id: String(body?.captcha_id ?? ""),
    captcha_answer: body?.captcha_answer as string | number,
    device_token: body?.device_token,
    fingerprint: body?.fingerprint,
  });
  if (!r.ok) return err(r.code, r.message, r.status);
  return json({ listing: r.value.listing, order: r.value.order }, 201);
});

/** Ops/marketplace metrics (derived live: policy, listings, GMV, fees,
 * seller payables — the console strip). */
route("GET", "/api/resale/metrics", () => json(resaleMetrics()));

/* -- P2-S7 (floor row 54): promo codes — validate, create, list, metrics -- */

/** The public validation + preview: the itemized quote a fan would pay with
 * the code, or the named refusal (never a silent no-discount). */
route("POST", "/api/promos/validate", ({ body, user }) => {
  const event = db.query("SELECT * FROM events WHERE slug = ?").get(body?.event_slug ?? body?.slug) as any;
  if (!event) return err("NOT_FOUND", "event not found", 404);
  const tier = body?.tier_id
    ? (db.query("SELECT * FROM tiers WHERE id = ? AND event_id = ?").get(body.tier_id, event.id) as any)
    : (db.query("SELECT * FROM tiers WHERE event_id = ? ORDER BY price_minor LIMIT 1").get(event.id) as any);
  if (!tier) return err("NOT_FOUND", "tier not found", 404);
  const qty = Math.max(1, Math.min(10, Math.floor(Number(body?.qty ?? 1))));
  const check = validatePromo(event.id, tier.price_minor, qty, String(body?.code ?? ""), user?.id ?? null);
  if (!check.ok) return err(check.code, check.message, check.status);
  const railId = (body?.rail ?? railsForMarket(event.market)[0].id) as RailId;
  const q = quote(event.market, railId, tier.price_minor, qty, check.value.basis);
  const promo = check.value.promo;
  return json({
    ok: true,
    promo: {
      code: promo.code, kind: promo.kind, value: promo.value, funded_by: promo.funded_by,
      discount_minor: check.value.discount_minor,
      list_face_minor: tier.price_minor * qty,
    },
    quote: q,
    formatted: { total: formatMinor(q.total, q.ccy), discount: formatMinor(check.value.discount_minor, q.ccy) },
  });
});

/** Admin/promoter: create a code against one of the promoter's own events. */
route("POST", "/api/promos", ({ body, user }) => {
  // LR03 (T9-flagged defect, fixed): checkRole takes a REQUIRED_ROLE route
  // KEY, not a role list — the old array coerced to the non-matching key
  // "admin,promoter,staff", so the role part was a historical no-op (any
  // authenticated user, fans included, passed). Real promoter-class guard:
  if (!user) return err("UNAUTHORIZED", "admin/promoter only", 401);
  if (user.role !== "admin" && user.role !== "promoter" && user.role !== "staff") {
    return err("FORBIDDEN", "admin/promoter only (RBAC matrix, view 14 S1)", 403, { required_role: "promoter", your_role: user.role });
  }
  try {
    const { promo } = createPromo(user, body ?? {});
    return json({ promo }, 201);
  } catch (e) {
    if (e instanceof PromoAdminError) return err(e.code, e.message, e.status);
    return err("PROMO_CREATE_FAILED", e instanceof Error ? e.message : "failed", 500);
  }
});

route("GET", "/api/promos", ({ url, user }) => {
  // LR03 (T9-flagged defect, fixed): same no-op-array guard as POST above —
  // replaced with a real promoter-class rank check.
  if (!user) return err("UNAUTHORIZED", "admin/promoter only", 401);
  if (user.role !== "admin" && user.role !== "promoter" && user.role !== "staff") {
    return err("FORBIDDEN", "admin/promoter only (RBAC matrix, view 14 S1)", 403, { required_role: "promoter", your_role: user.role });
  }
  const all = listPromos();
  const eventSlug = url.searchParams.get("event_slug");
  const mine = eventSlug
    ? all.promos.filter((p) => p.event_slug === eventSlug)
    : all.promos;
  return json({ promos: mine });
});

route("GET", "/api/admin/promo-metrics", () => json(promoMetrics()));

/* -- P2-S7 (floor row 23): split-pay group checkout -- */

/** Create a group order (4–10 tickets, one share per payer). */
route("POST", "/api/group/orders", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const result = createGroupOrder(user, {
    slug: body?.slug,
    tier_id: body?.tier_id,
    qty: body?.qty,
    shares: body?.shares,
    promo_code: body?.promo_code ?? null,
    device_token: body?.device_token,
    fingerprint: body?.fingerprint,
  });
  if (!result.ok) return err(result.code, result.message, result.status);
  if (result.queued) {
    return json({ queued: true, queue_ticket_id: result.queue_ticket_id, position: result.position, order_id: result.order_id }, 202);
  }
  return json({ queued: false, group: result.group }, 201);
});

/** The captcha-gated atomic hold + the share-slice freeze. */
route("POST", "/api/group/orders/:id/hold", ({ params, body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const result = holdGroupSeats(user, {
    order_id: params.id,
    captcha_id: body?.captcha_id,
    captcha_answer: body?.captcha_answer,
  });
  if (!result.ok) return err(result.code, result.message, result.status);
  return json({ group: result.group }, 201);
});

/** The lead's group board: share links, progress, window. */
route("GET", "/api/group/orders/:id", ({ params, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const view = groupView(params.id, user.id);
  if (!view) return err("NOT_FOUND", "group order not found", 404);
  return json({ group: view });
});

/** A payer's share view (claim-token capability — the link IS the access). */
route("GET", "/api/group/shares/:id", ({ params, url }) => {
  const share = shareById(params.id);
  if (!share) return err("NOT_FOUND", "share not found", 404);
  const claim = url.searchParams.get("t") ?? url.searchParams.get("claim_token") ?? "";
  if (share.claim_token !== claim) return err("SHARE_CLAIM_INVALID", "this share link is not valid — ask your group lead for a fresh link", 403);
  return json({ share: shareView(share) });
});

/** A payer pays THEIR share: per-payer fraud screen + captcha + their own
 * rail + their own itemized quote — the split-pay money path. */
route("POST", "/api/group/shares/:id/pay", ({ params, body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const result = payShare(user, {
    share_id: params.id,
    claim_token: body?.claim_token ?? body?.t,
    rail: body?.rail,
    captcha_id: body?.captcha_id,
    captcha_answer: body?.captcha_answer,
    device_token: body?.device_token,
    payer_label: body?.payer_label ?? null,
    fingerprint: body?.fingerprint,
  });
  if (!result.ok) return err(result.code, result.message, result.status);
  return json({ intent: result.intent, quote: result.quote, share: result.share }, 201);
});

route("GET", "/api/admin/group-metrics", () => json(groupMetrics()));

/* -- gate ops (staff, view 13) -- */

route("POST", "/api/gate/scan", ({ body }) => {
  const code = String(body?.code ?? "").trim();
  const lane = String(body?.lane ?? "lane-a");
  const steward = String(body?.steward_id ?? "steward-1");
  if (!code) return err("BAD_REQUEST", "code required", 400);
  const outcome = gateScan(code, lane, steward);
  return json(outcome);
});

route("GET", "/api/gate/scans", () => {
  const scans = db.query("SELECT * FROM scans ORDER BY id DESC LIMIT 50").all() as any[];
  return json({ scans });
});

route("GET", "/api/gate/revocations", () => json({ snapshot: revocationSnapshot() }));

/* -- field kit (view 13 field side — offline scanner/POS devices, mirrors platform/edge) -- */

route("POST", "/api/field/bootstrap", ({ body }) => {
  const lane = String(body?.lane ?? "").trim();
  const stewardId = String(body?.steward_id ?? "").trim();
  if (!lane || !stewardId) return err("BAD_REQUEST", "lane and steward_id are required", 400);
  let eventId = body?.event_id ? String(body.event_id) : null;
  if (!eventId) {
    const latest = db
      .query(
        `SELECT r.event_id FROM admission_rights r JOIN events e ON e.id = r.event_id
         WHERE r.status = 'ACTIVE' ORDER BY r.issued_at DESC LIMIT 1`,
      )
      .get() as { event_id: string } | undefined;
    if (!latest) return err("NOT_FOUND", "no event with active rights to bootstrap a device against", 404);
    eventId = latest.event_id;
  }
  const posSeats = Math.max(0, Math.floor(Number(body?.pos_seats ?? 0)) || 0);
  try {
    return json({ bootstrap: fieldBootstrap(eventId, lane, stewardId, posSeats) });
  } catch (e) {
    return err("BOOTSTRAP_FAILED", e instanceof Error ? e.message : "bootstrap failed", 400);
  }
});

route("POST", "/api/field/sync", ({ body }) => {
  try {
    return json(fieldSync(body?.batch));
  } catch (e) {
    if (e instanceof FieldSyncError) return err("FIELD_SYNC", e.message, e.status);
    throw e;
  }
});

route("GET", "/api/field/closeout", ({ url }) => {
  const eventId = url.searchParams.get("event_id");
  if (!eventId) return err("BAD_REQUEST", "event_id is required", 400);
  return json(fieldCloseout(eventId));
});

route("GET", "/api/field/exceptions", ({ url }) => {
  const eventId = url.searchParams.get("event_id");
  const exceptions = eventId
    ? db.query("SELECT * FROM field_exceptions WHERE event_id = ? ORDER BY id").all(eventId)
    : db.query("SELECT * FROM field_exceptions ORDER BY id DESC LIMIT 50").all();
  return json({ exceptions });
});

route("POST", "/api/field/exceptions/:id/adjudicate", ({ params, body }) => {
  const decision = String(body?.decision ?? "").trim();
  if (decision.length < 10) {
    return err("BAD_REQUEST", "a written adjudication decision is required (view 13: every conflict gets a written decision)", 400);
  }
  const res = adjudicateException(Number(params.id), decision);
  if (!res.ok) return err("NOT_FOUND", `no OPEN exception ${params.id}`, 404);
  return json(res);
});

/* -- promoter (RBAC demo) -- */

route("GET", "/api/promoter/events", ({ user }) => {
  // LR03 D1: promoter scope — an OWNED event is listed only to its owner
  // (staff/admin back-of-house see everything). House/unowned (seeded)
  // events stay open to the promoter class, so the demo posture is intact.
  const unscoped = !user || user.role === "staff" || user.role === "admin";
  const rows = (
    unscoped
      ? db.query("SELECT id, slug, title, category, city, country, market, venue, starts_at, status, organizer, currency, cover FROM events WHERE status != 'DRILL' ORDER BY starts_at").all()
      : db
          .query(
            `SELECT e.id, e.slug, e.title, e.category, e.city, e.country, e.market, e.venue, e.starts_at, e.status, e.organizer, e.currency, e.cover
             FROM events e LEFT JOIN event_owners o ON o.event_id = e.id
             WHERE e.status != 'DRILL' AND (o.event_id IS NULL OR o.owner_id = ?)
             ORDER BY e.starts_at`,
          )
          .all(user!.id)
  ) as any[];
  const events = rows.map((row) => {
    const tiers = db.query("SELECT id, name, price_minor, remaining FROM tiers WHERE event_id = ? ORDER BY price_minor").all(row.id) as any[];
    const sold = (db.query("SELECT COALESCE(SUM(qty),0) AS c FROM orders WHERE event_id = ? AND state = 'PAID_ISSUED'").get(row.id) as { c: number }).c;
    const allocated = (db.query("SELECT COALESCE(SUM(qty - released - issued),0) AS a FROM allocations WHERE event_id = ?").get(row.id) as { a: number }).a;
    const compIssued = (db.query("SELECT COALESCE(SUM(issued),0) AS c FROM allocations WHERE event_id = ?").get(row.id) as { c: number }).c;
    const capacity = tiers.reduce((s, t) => s + t.remaining, 0) + sold + allocated + compIssued;
    return {
      id: row.id, slug: row.slug, title: row.title, category: row.category, city: row.city,
      country: row.country, market: row.market, venue: row.venue, starts_at: row.starts_at,
      status: row.status, organizer: row.organizer, currency: row.currency, cover: row.cover,
      tier_count: tiers.length, inventory_remaining: tiers.reduce((s, t) => s + t.remaining, 0),
      tickets_sold: sold, capacity, allocated, comp_issued: compIssued, from_price_minor: tiers[0]?.price_minor ?? null,
    };
  });
  return json({ events });
});

/** Promoter self-service setup (S2): zones, price tiers, venue-map JSON in one
 * call — a created event is live in discovery immediately (no approval step:
 * status ON_SALE from the start, per the ≤1-min acceptance demo). */
route("POST", "/api/promoter/events", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "promoter authentication required", 401);
  const title = String(body?.title ?? "").trim();
  if (title.length < 3) return err("VALIDATION", "title must be at least 3 characters", 400);
  const baseSlug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "event";
  let slug = baseSlug;
  for (let i = 2; db.query("SELECT 1 FROM events WHERE slug = ?").get(slug); i++) slug = `${baseSlug}-${i}`;
  const market = body?.market === "ZA" ? "ZA" : "ZW";
  const id = `evt_${randomBytes(4).toString("hex")}`;
  const startsAt = String(body?.starts_at ?? "2027-05-01T18:00:00+02:00");
  // v2.7 (floor row 8): seat-level houses — when body.seat_level is true the
  // venue map's seat geometry (per-zone rows/seats_per_row) derives REAL seat
  // rows and the map IS the inventory: tier remaining == its seat count
  const seatLevel = body?.seat_level === true && body?.venue_map_kind === "seated";
  const zonesIn: { name: string; rows?: number; seats_per_row?: number }[] = Array.isArray(body?.zones) && body.zones.length
    ? body.zones.map((z: any) => ({
        name: String(z?.name ?? "Main"),
        rows: Math.min(20, Math.max(1, Math.floor(Number(z?.rows ?? 8)))),
        seats_per_row: Math.min(30, Math.max(1, Math.floor(Number(z?.seats_per_row ?? 12)))),
      }))
    : [{ name: "Main", ...(seatLevel ? { rows: 8, seats_per_row: 12 } : {}) }];
  const tiersIn: { name: string; zone?: string; price_minor: number; remaining: number; per_order_limit?: number }[] =
    Array.isArray(body?.tiers) && body.tiers.length
      ? body.tiers.map((t: any) => ({
          name: String(t?.name ?? "GA"), zone: t?.zone ? String(t.zone) : undefined,
          price_minor: Math.max(0, Math.floor(Number(t?.price_minor ?? 1000))),
          remaining: Math.max(0, Math.floor(Number(t?.remaining ?? 200))),
          per_order_limit: Math.min(8, Math.max(1, Math.floor(Number(t?.per_order_limit ?? 4)))),
        }))
      : [{ name: "GA", price_minor: 1000, remaining: 200, per_order_limit: 4 }];
  for (const t of tiersIn) {
    if (t.price_minor < 0 || t.remaining < 0) return err("VALIDATION", "tier price/remaining must be >= 0", 400);
  }
  // venue-map JSON (clean format from day one — view 28): sections map to zones
  const zoneIds: string[] = [];
  const venueMap = {
    version: 1,
    kind: body?.venue_map_kind === "seated" ? "seated" : "ga",
    ...(seatLevel ? { seat_level: true } : {}),
    sections: zonesIn.map((z, i) => ({
      id: `s${i + 1}`, name: z.name, kind: body?.venue_map_kind === "seated" ? "seated" : "ga",
      ...(body?.venue_map_kind === "seated" ? { rows: z.rows ?? 12, seats_per_row: z.seats_per_row ?? 24 } : {}),
      zone: z.name,
    })),
  };
  const tx = db.transaction(() => {
    // task 2-a (directive §7.2): promoter-console events are PUBLISHED at
    // creation, authorized-by-construction — this route is the existing
    // authenticated promoter self-service creation site (REQUIRED_ROLE
    // "promoter"+), the exact class of site directive §7.1 names as the
    // ONLY legitimate path into the commerce model. Catalog-imported records
    // NEVER enter events in this task. Explicit values (not a column
    // default) keep the fail-closed rule honest for every other writer.
    db.run(`INSERT INTO events (id, slug, title, category, city, country, market, venue, starts_at, organizer, cover, description, currency, venue_map_json, publication_status, published_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id, slug, title, String(body?.category ?? "music"), String(body?.city ?? (market === "ZW" ? "Harare" : "Johannesburg")), market, market,
       String(body?.venue ?? "TBA"), startsAt, String(body?.organizer ?? user?.name ?? "Promoter"),
       String(body?.cover ?? "/brand/cat-music.png"), String(body?.description ?? ""), String(body?.currency ?? (market === "ZW" ? "USD" : "ZAR")), JSON.stringify(venueMap), "PUBLISHED", now()]);
    // LR03 D1: the creating principal owns the venue-map surface from birth
    // (additive event_owners row — module-owned schema; db.ts stays frozen)
    db.run("INSERT OR IGNORE INTO event_owners (event_id, owner_id, owner_name, claimed_at) VALUES (?,?,?,?)", [id, user.id, user.name, now()]);
    for (const z of zonesIn) {
      const zoneId = `zone_${randomBytes(3).toString("hex")}`;
      zoneIds.push(zoneId);
      db.run("INSERT INTO zones (id, event_id, name) VALUES (?,?,?)", [zoneId, id, z.name]);
    }
    for (const t of tiersIn) {
      const zoneIdx = Math.max(0, zonesIn.findIndex((z) => z.name === (t.zone ?? zonesIn[0].name)));
      db.run("INSERT INTO tiers (id, event_id, zone_id, name, price_minor, remaining, capacity, per_order_limit) VALUES (?,?,?,?,?,?,?,?)",
        [`tier_${randomBytes(3).toString("hex")}`, id, zoneIds[zoneIdx] ?? zoneIds[0], t.name, t.price_minor, t.remaining, t.remaining, t.per_order_limit ?? 4]);
    }
    // v2.7 (row 8): the seat rows derive from the map — remaining == seat
    // count per seated tier (seedSeatsForEvent sets both together)
    if (seatLevel) seedSeatsForEvent(id, venueMap as Parameters<typeof seedSeatsForEvent>[1]);
  });
  tx();
  // Amendment 01: the event.published partner event — self-service event
  // creation is a real catalog change; subscribers (retail tills, bank
  // modules, affiliates) hear it first through their signed deliveries.
  void emitPartnerEvent("event.published", {
    event_id: id, slug, title, market,
    city: String(body?.city ?? (market === "ZW" ? "Harare" : "Johannesburg")),
  }).catch(() => {});
  return json({ created: { id, slug, venue_map: venueMap } }, 201);
});

/* -- R8/E19 (TM1-class): the venue layout editor — the drag-and-drop
 * surface's engine side. GET answers the parsed map + capacity math + the
 * honest editability verdict; PUT replaces the map on a ZERO-engagement
 * house only (409 VENUE_MAP_LOCKED the moment any seat/right/hold/alloc/
 * comp exists — the seat-conservation invariant is unbreakable through
 * this path). The PUT body parses in-handler: the dispatcher pre-parses
 * POST bodies only (the /api/seller/profile PUT pattern), and the
 * normalizePath RBAC guard covers "GET /api/promoter/events" — "PUT
 * /api/promoter/events" has no REQUIRED_ROLE entry (auth.ts is a frozen
 * contract), so the 401/403 pair is enforced here with the same matrix
 * semantics (fan 403; promoter/staff/admin pass). */
route("GET", "/api/promoter/events/:slug/venue-map", ({ params, user }) => {
  try {
    return json(getVenueMap(user ?? null, params.slug));
  } catch (e) {
    if (e instanceof VenueEditorError) return err(e.code, e.message, e.status);
    throw e;
  }
});

route("PUT", "/api/promoter/events/:slug/venue-map", async ({ req, params, user }) => {
  if (!user) return err("UNAUTHORIZED", "promoter authentication required", 401);
  if (user.role === "fan") {
    return err("FORBIDDEN", "role 'promoter' required (RBAC matrix, view 14 S1)", 403, { required_role: "promoter", your_role: user.role });
  }
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  try {
    return json(putVenueMap(user, params.slug, body));
  } catch (e) {
    if (e instanceof VenueEditorError) return err(e.code, e.message, e.status);
    throw e;
  }
});

/* -- promoter allocations (S3 floor row: holds, allocations & comp blocks —
 * "Promoter/artist holdbacks up to 5–10% of house"; comp issuance from these
 * pools is S7 door lists). Seats move OUT of saleable by the same guarded
 * decrement that makes oversell impossible; releases move them back. */

function tierPool(tierId: string) {
  const t = db.query("SELECT * FROM tiers WHERE id = ?").get(tierId) as any;
  if (!t) return null;
  const allocated = (db
    .query("SELECT COALESCE(SUM(qty - released - issued),0) AS a, COALESCE(SUM(issued),0) AS ci FROM allocations WHERE tier_id = ?")
    .get(tierId) as { a: number; ci: number });
  const sold = (db
    .query("SELECT COALESCE(SUM(qty),0) AS s FROM holds WHERE tier_id = ? AND state = 'CONSUMED'")
    .get(tierId) as { s: number }).s;
  const held = (db
    .query("SELECT COALESCE(SUM(qty),0) AS h FROM holds WHERE tier_id = ? AND state = 'ACTIVE'")
    .get(tierId) as { h: number }).h;
  return {
    tier_id: t.id, name: t.name, capacity: t.capacity ?? t.remaining + sold,
    saleable: t.remaining, allocated: allocated.a, comp_issued: allocated.ci, sold, held,
    allocated_pct_of_house: t.capacity ? Math.round((allocated.a / t.capacity) * 1000) / 10 : 0,
  };
}

route("GET", "/api/promoter/allocations", ({ url, user }) => {
  void user;
  const eventId = url.searchParams.get("event_id");
  const rows = (
    eventId
      ? db.query("SELECT * FROM allocations WHERE event_id = ? ORDER BY created_at DESC").all(eventId)
      : db.query("SELECT * FROM allocations ORDER BY created_at DESC LIMIT 100").all()
  ) as any[];
  const eventIds = [...new Set(rows.map((r) => r.event_id))];
  const summaries = eventIds.map((eid) => {
    const ev = db.query("SELECT id, slug, title FROM events WHERE id = ?").get(eid) as any;
    const tiers = (db.query("SELECT id FROM tiers WHERE event_id = ?").all(eid) as { id: string }[]).map((x) => tierPool(x.id));
    return {
      event: ev,
      tiers,
      house: {
        capacity: tiers.reduce((s, t) => s + (t?.capacity ?? 0), 0),
        allocated: tiers.reduce((s, t) => s + (t?.allocated ?? 0), 0),
        allocated_pct: tiers.length && tiers[0]?.capacity
          ? Math.round((tiers.reduce((s, t) => s + (t?.allocated ?? 0), 0) / tiers.reduce((s, t) => s + (t?.capacity ?? 0), 0)) * 1000) / 10
          : 0,
      },
    };
  });
  return json({
    allocations: rows.map((r) => ({
      id: r.id, event_id: r.event_id, tier_id: r.tier_id, kind: r.kind,
      qty: r.qty, released: r.released, issued: r.issued ?? 0,
      live: r.qty - r.released - (r.issued ?? 0),
      note: r.note, created_by: r.created_by, created_at: r.created_at,
    })),
    summaries,
  });
});

route("POST", "/api/promoter/allocations", ({ body, user }) => {
  const eventId = String(body?.event_id ?? "");
  const tierId = String(body?.tier_id ?? "");
  const kind = String(body?.kind ?? "COMP").toUpperCase();
  const qty = Math.floor(Number(body?.qty ?? 0));
  const note = String(body?.note ?? "").slice(0, 200);
  if (!["COMP", "ARTIST", "PROMO", "HOLDBACK"].includes(kind)) {
    return err("VALIDATION", "kind must be one of COMP | ARTIST | PROMO | HOLDBACK", 400);
  }
  const tier = db.query("SELECT * FROM tiers WHERE id = ? AND event_id = ?").get(tierId, eventId) as any;
  if (!tier) return err("NOT_FOUND", "tier not found for this event", 404);
  if (!Number.isInteger(qty) || qty < 1) return err("VALIDATION", "qty must be a positive integer", 400);
  // v2.7 (row 8) named residual: pooled allocations refuse on seat-level
  // tiers — seating a pooled comp/holdback house is a later landing (the
  // refusal is the honest answer; conservation is never approximated)
  if (isSeatedTier(tierId)) {
    return err("SEATS_INVALID", "seat-level houses don't take pooled allocations yet — comp pools ride GA houses (named residual, row 8)", 409);
  }
  // guarded move out of saleable — same construction that makes oversell impossible
  const res = db.run("UPDATE tiers SET remaining = remaining - ? WHERE id = ? AND remaining >= ?", [qty, tierId, qty]);
  if (res.changes === 0) {
    return err("INSUFFICIENT_SALEABLE", `only ${tier.remaining} saleable seats in this tier — allocation rejected, conservation holds`, 409);
  }
  const id = `alloc_${randomBytes(5).toString("hex")}`;
  db.run("INSERT INTO allocations (id, event_id, tier_id, kind, qty, released, note, created_by, created_at) VALUES (?,?,?,?,?,0,?,?,?)",
    [id, eventId, tierId, kind, qty, note, user?.name ?? "promoter", now()]);
  return json({ allocation: { id, event_id: eventId, tier_id: tierId, kind, qty, live: qty, note }, tier_pool: tierPool(tierId) }, 201);
});

route("POST", "/api/promoter/allocations/:id/release", ({ params, body }) => {
  const row = db.query("SELECT * FROM allocations WHERE id = ?").get(params.id) as any;
  if (!row) return err("NOT_FOUND", "allocation not found", 404);
  const live = row.qty - row.released - (row.issued ?? 0);
  const n = Math.min(Math.floor(Number(body?.qty ?? live)), live);
  if (!Number.isInteger(n) || n < 1) return err("VALIDATION", `release qty must be between 1 and ${live}`, 400);
  const tx = db.transaction(() => {
    db.run("UPDATE allocations SET released = released + ? WHERE id = ?", [n, row.id]);
    db.run("UPDATE tiers SET remaining = remaining + ? WHERE id = ?", [n, row.tier_id]); // seats return to saleable
  });
  tx();
  return json({ released: n, tier_pool: tierPool(row.tier_id) });
});

/* -- S7: door lists + dual-control comps (Phase 1 plan view 8; floor views
 * 29–30). Comp issuance exists ONLY behind two distinct authorizers; the
 * door list reconciles check-ins against scans; settlement sheets equal the
 * ledger to the cent. All promoter+ routes (normalizePath maps /api/promoter/*
 * to the promoter guard — fan 403s, view 14 RBAC matrix). -- */

route("GET", "/api/promoter/comps", ({ url }) => {
  const eventId = url.searchParams.get("event_id") ?? undefined;
  return json({ requests: listCompRequests(eventId) });
});

route("POST", "/api/promoter/comps", ({ body, user }) => {
  if (!user) return err("FORBIDDEN", "promoter required", 403);
  try {
    const { request, pool } = requestComps(body ?? {}, user);
    return json({ request, pool }, 201);
  } catch (e) {
    if (e instanceof CompsError) return err(e.code, e.message, e.status);
    throw e;
  }
});

function decideRoute(decision: "authorize" | "deny" | "cancel") {
  return ({ params, user }: Ctx): Response => {
    if (!user) return err("FORBIDDEN", "promoter required", 403);
    try {
      const out = decideComp(params.id, decision, user);
      return json(out);
    } catch (e) {
      if (e instanceof CompsError) return err(e.code, e.message, e.status);
      throw e;
    }
  };
}

route("POST", "/api/promoter/comps/:id/authorize", decideRoute("authorize"));
route("POST", "/api/promoter/comps/:id/deny", decideRoute("deny"));
route("POST", "/api/promoter/comps/:id/cancel", decideRoute("cancel"));

route("GET", "/api/promoter/door-list", ({ url }) => {
  const eventId = url.searchParams.get("event_id");
  if (!eventId) return err("BAD_REQUEST", "event_id is required", 400);
  try {
    return json(doorList(eventId));
  } catch (e) {
    if (e instanceof CompsError) return err(e.code, e.message, e.status);
    throw e;
  }
});

route("GET", "/api/promoter/settlement", ({ url }) => {
  const eventId = url.searchParams.get("event_id");
  if (!eventId) return err("BAD_REQUEST", "event_id is required", 400);
  try {
    return json(settlementSheet(eventId));
  } catch (e) {
    if (e instanceof SettlementError) return err(e.code, e.message, e.status);
    throw e;
  }
});

route("GET", "/api/promoter/pulse", ({ url }) => {
  const eventId = url.searchParams.get("event_id");
  if (!eventId) return err("BAD_REQUEST", "event_id is required", 400);
  try {
    return json(promoterPulse(eventId));
  } catch (e) {
    if (e instanceof CompsError) return err(e.code, e.message, e.status);
    throw e;
  }
});

/* -- S8: box-office POS + ESC/POS receipts (staff; Phase 1 plan view 9) -- */

route("POST", "/api/pos/shift", ({ body }) => {
  const eventId = String(body?.event_id ?? "");
  const lane = String(body?.lane ?? "box-office").trim() || "box-office";
  try {
    return json({ shift: posShiftOpen(eventId, lane) }, 201);
  } catch (e) {
    if (e instanceof PosError) return err(e.code, e.message, e.status);
    throw e;
  }
});

route("GET", "/api/pos/shift", ({ url }) => {
  const eventId = url.searchParams.get("event_id");
  const lane = url.searchParams.get("lane") ?? "box-office";
  if (!eventId) return err("BAD_REQUEST", "event_id is required", 400);
  try {
    return json({ shift: posShiftStatus(eventId, lane) });
  } catch (e) {
    if (e instanceof PosError) return err(e.code, e.message, e.status);
    throw e;
  }
});

route("POST", "/api/pos/sale", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "staff authentication required", 401);
  try {
    const result = posSaleCore({
      event_id: String(body?.event_id ?? ""),
      tier_id: String(body?.tier_id ?? ""),
      qty: Number(body?.qty ?? 1),
      lane: String(body?.lane ?? "box-office").trim() || "box-office",
      operatorName: user.name,
      operatorUserId: user.id,
      tender: {
        kind: body?.tender === "CARD" ? "CARD" : "CASH",
        tenderedMinor: body?.tendered_minor !== undefined && body?.tendered_minor !== null ? Number(body.tendered_minor) : undefined,
      },
      buyerName: body?.buyer_name ? String(body.buyer_name) : undefined,
    });
    return json(result, 201);
  } catch (e) {
    if (e instanceof PosError) return err(e.code, e.message, e.status);
    throw e;
  }
});

route("POST", "/api/pos/shift/close", ({ body }) => {
  const eventId = String(body?.event_id ?? "");
  const lane = String(body?.lane ?? "box-office").trim() || "box-office";
  if (!eventId) return err("BAD_REQUEST", "event_id is required", 400);
  try {
    return json(posShiftClose(eventId, lane));
  } catch (e) {
    if (e instanceof PosError) return err(e.code, e.message, e.status);
    throw e;
  }
});

route("GET", "/api/pos/receipt/:id", ({ params }) => {
  try {
    return json(posReceipt(Number(params.id)));
  } catch (e) {
    if (e instanceof PosError) return err(e.code, e.message, e.status);
    throw e;
  }
});

/* -- S8: T+3 payouts (admin; dual control) + fraud v1 metrics -- */

route("GET", "/api/admin/payouts", ({ url }) => {
  return json({ payouts: listPayouts(url.searchParams.get("event_id") ?? undefined) });
});

route("POST", "/api/admin/payouts/prepare", ({ body }) => {
  const eventId = String(body?.event_id ?? "");
  if (!eventId) return err("BAD_REQUEST", "event_id is required", 400);
  try {
    return json({ payout: preparePayout(eventId, { dryRun: !!body?.dry_run }) }, 201);
  } catch (e) {
    if (e instanceof PayoutError) return err(e.code, e.message, e.status);
    throw e;
  }
});

route("POST", "/api/admin/payouts/:id/approve", ({ params, user }) => {
  if (!user) return err("FORBIDDEN", "admin required", 403);
  try {
    return json({ payout: approvePayout(params.id, user) });
  } catch (e) {
    if (e instanceof PayoutError) return err(e.code, e.message, e.status);
    throw e;
  }
});

route("GET", "/api/admin/payout-metrics", () => json(payoutMetrics()));

route("GET", "/api/admin/fraud-metrics", () => json({ ...fraudMetrics(), v2: { queue: fraudQueue().stats, rules: { per_event_order_cap: 4, fingerprint_flag_score: 40, fingerprint_block_score: 90 } } }));

/* -- fraud v2 review queue (GA) -- */

route("GET", "/api/admin/fraud-queue", () => json(fraudQueue()));

route("POST", "/api/admin/fraud-review/:id", ({ params, body, user }) => {
  const action = String(body?.action ?? "");
  if (action !== "APPROVED" && action !== "REJECTED") return err("INVALID_ACTION", "action must be APPROVED or REJECTED", 400);
  const res = resolveReview(params.id, action, { id: user!.id, name: user!.name });
  if (!res.ok) return err(res.error ?? "REVIEW_ERROR", `review ${params.id}: ${res.error}`, res.error === "NOT_FOUND" ? 404 : 409);
  return json({ resolved: true, review_id: params.id, status: action, reviewed_by: user!.name });
});

/* -- exit-criteria measurement rig (GA, register §5.6) -- */

/** The four Phase 1 exit criteria, derived live — the rig runs with the GA
 * deploy; until real production data exists each criterion reports its
 * honest sandbox posture (NOT MEASURED where the measurement itself is a
 * GA-deploy artifact, per the MVP-cut register §3). */
route("GET", "/api/admin/exit-criteria", () => {
  const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
  // (1) run-rate: ledger-verified tickets sold, trailing 30d annualized
  const sold30 = (db.query("SELECT COALESCE(SUM(qty),0) AS q FROM holds WHERE state = 'CONSUMED' AND created_at > ?").get(since30) as { q: number }).q;
  const soldTotal = (db.query("SELECT COALESCE(SUM(qty),0) AS q FROM holds WHERE state = 'CONSUMED'").get() as { q: number }).q;
  const runRate = sold30 * 12;
  // (2) uptime: monitor-derived across on-sale windows (samples posted by the
  // external prober — the monitor is a GA deploy)
  const samples = db.query("SELECT COUNT(*) AS n, SUM(ok) AS ok FROM monitor_samples WHERE created_at > ?").get(since30) as { n: number; ok: number | null };
  const uptime = samples.n > 0 ? (samples.ok ?? 0) / samples.n : null;
  // (3) fraud share of GMV: chargeback-signal value / captured gross
  const gmv = (db.query("SELECT COALESCE(SUM(json_extract(payload_json, '$.amount')),0) AS s FROM ledger_events WHERE kind = 'payment_captured'").get() as { s: number }).s;
  const cbValue = (db.query("SELECT COALESCE(SUM(amount_minor),0) AS s FROM chargeback_signals").get() as { s: number }).s;
  const fraudShare = gmv > 0 ? cbValue / gmv : null;
  // (4) promoter NPS: sampled survey (9-10 promoters, 0-6 detractors)
  const npsRows = db.query("SELECT score, COUNT(*) AS c FROM nps_responses GROUP BY score").all() as { score: number; c: number }[];
  const npsN = npsRows.reduce((a, r) => a + r.c, 0);
  const promoters = npsRows.filter((r) => r.score >= 9).reduce((a, r) => a + r.c, 0);
  const detractors = npsRows.filter((r) => r.score <= 6).reduce((a, r) => a + r.c, 0);
  const nps = npsN > 0 ? Math.round((100 * (promoters - detractors)) / npsN) : null;
  return json({
    criteria: [
      {
        id: "run_rate",
        target: "550,000+ tickets/yr (ledger-verified, annualized final month)",
        value: runRate,
        formatted: `${runRate.toLocaleString("en-GB")} tickets/yr annualized (sold last 30d: ${sold30.toLocaleString("en-GB")} · sold to date: ${soldTotal.toLocaleString("en-GB")})`,
        met: runRate >= 550_000,
        posture: "sandbox ledgers only — meaningful from first paid GA on-sales",
      },
      {
        id: "uptime",
        target: "99.99% monitor-derived across on-sale windows",
        value: uptime,
        formatted: uptime === null ? "NOT MEASURED — no monitor samples yet (the uptime monitor is a GA deploy)" : `${(uptime * 100).toFixed(3)}% of ${samples.n} on-sale-window probes (trailing 30d)`,
        met: uptime !== null && uptime >= 0.9999,
        posture: "probe API live; the hosted monitor stands up with the GA deploy",
      },
      {
        id: "fraud_share",
        target: "< 0.3% of GMV (chargeback + ledger recon share)",
        value: fraudShare,
        formatted: fraudShare === null ? "NOT MEASURED — no captured GMV yet" : `${(fraudShare * 100).toFixed(3)}% of GMV (${(cbValue / 100).toFixed(2)} of ${(gmv / 100).toFixed(2)} captured, chargeback-signal value)`,
        met: fraudShare !== null && fraudShare < 0.003,
        posture: "fraud v2 files the signals live; the loss-share is real from first chargeback",
      },
      {
        id: "promoter_nps",
        target: "> 40 (sampled monthly survey)",
        value: nps,
        formatted: nps === null ? "NOT MEASURED — no survey responses yet" : `NPS ${nps} from ${npsN} response(s) (promoters ${promoters} · detractors ${detractors})`,
        met: nps !== null && nps > 40,
        posture: "survey API live (promoter-facing); the 40-LOI onboarding is the measurement base",
      },
    ],
    rig: {
      monitor_probe_api: "POST /api/ops/monitor/probe (the hosted prober posts on-sale-window samples)",
      nps_api: "POST /api/admin/nps (promoter role; one response per promoter per event)",
      derived_from: "holds CONSUMED (ledger-verified sales) · monitor_samples · chargeback_signals vs payment_captured · nps_responses",
    },
  });
});

/** Promoter NPS survey response — one per promoter per event (re-response
 * replaces: the survey is sampled monthly, the latest answer stands). */
route("POST", "/api/admin/nps", ({ body, user }) => {
  const score = Number(body?.score);
  if (!Number.isInteger(score) || score < 0 || score > 10) return err("INVALID_SCORE", "score must be an integer 0-10", 400);
  const eventId = body?.event_id ? String(body.event_id) : null;
  db.run(
    "INSERT INTO nps_responses (promoter_user_id, event_id, score, comment, created_at) VALUES (?,?,?,?,?) ON CONFLICT(promoter_user_id, event_id) DO UPDATE SET score = excluded.score, comment = excluded.comment, created_at = excluded.created_at",
    [user!.id, eventId, score, String(body?.comment ?? "").slice(0, 500), now()],
  );
  return json({ recorded: true, score, event_id: eventId }, 201);
});

/** The uptime monitor's probe intake — the external prober posts here from
 * the GA deploy; sandbox drills post deterministic windows. */
route("POST", "/api/ops/monitor/probe", ({ body }) => {
  const probe = String(body?.probe ?? "onsale-window");
  const ok = !!body?.ok;
  const latency = body?.latency_ms == null ? null : Number(body.latency_ms);
  const windowStart = String(body?.window_start ?? now().slice(0, 13)); // hour precision default
  db.run("INSERT INTO monitor_samples (window_start, probe, ok, latency_ms, detail, created_at) VALUES (?,?,?,?,?,?)", [
    windowStart, probe, ok ? 1 : 0, latency, body?.detail ? String(body.detail).slice(0, 300) : null, now(),
  ]);
  return json({ recorded: true }, 201);
});

/* -- the VERIFY gate registry (Phase 1 plan view 20 — 9 gates, written
 * confirmations only; Stripe ZA merchant-of-record first among them) -- */

route("GET", "/api/admin/verify-gates", () => {
  const gates = db.query("SELECT * FROM verify_gates ORDER BY id").all() as any[];
  return json({
    gates,
    summary: {
      total: gates.length,
      confirmed: gates.filter((g) => g.status === "CONFIRMED").length,
      pending: gates.filter((g) => g.status === "PENDING").length,
      waived: gates.filter((g) => g.status === "WAIVED").length,
      first: gates[0]?.id,
      standard: "written confirmation filed in the evidence vault — nothing else flips a VERIFY flag (blueprint view 51; Rule R7)",
    },
  });
});

route("POST", "/api/admin/verify-gates/:id/confirm", ({ params, body }) => {
  const gate = db.query("SELECT * FROM verify_gates WHERE id = ?").get(params.id) as { id: string; status: string } | undefined;
  if (!gate) return err("NOT_FOUND", `verify gate ${params.id} not found`, 404);
  const evidenceRef = String(body?.evidence_ref ?? "").trim();
  if (!evidenceRef) return err("EVIDENCE_REQUIRED", "a written confirmation needs its evidence-vault reference (Rule R7)", 400);
  db.run("UPDATE verify_gates SET status = 'CONFIRMED', evidence_ref = ?, confirmed_at = ? WHERE id = ?", [evidenceRef, now(), params.id]);
  return json({ confirmed: true, gate: params.id, evidence_ref: evidenceRef });
});

route("POST", "/api/admin/verify-gates/:id/waive", ({ params, body }) => {
  const gate = db.query("SELECT * FROM verify_gates WHERE id = ?").get(params.id) as { id: string } | undefined;
  if (!gate) return err("NOT_FOUND", `verify gate ${params.id} not found`, 404);
  db.run("UPDATE verify_gates SET status = 'WAIVED', evidence_ref = ?, confirmed_at = ? WHERE id = ?", [String(body?.reason ?? "founder waiver"), now(), params.id]);
  return json({ waived: true, gate: params.id });
});

/* -- on-call rotation (GA lane, schema v1.9): the live schedule the pager
 * follows — current + next week, escalation policy, full rotation. -- */
route("GET", "/api/ops/oncall", () => {
  const rows = db.query("SELECT * FROM oncall_rotation ORDER BY week_start").all() as any[];
  const today = now().slice(0, 10);
  const idx = rows.reduce((acc, r, i) => (r.week_start <= today ? i : acc), -1);
  return json({
    now: now(),
    today,
    live: idx >= 0,
    current: idx >= 0 ? rows[idx] : null,
    next: idx >= 0 && idx + 1 < rows.length ? rows[idx + 1] : null,
    escalation: {
      p1: "Founder pager — 15-min ack, 1h mobilization",
      p2: "primary → secondary handoff, 30-min ack",
      runbook: "platform/ops/runbooks/oncall-runbook.md",
    },
    rotation: rows,
  });
});

/* -- the G5 LOI register (schema v1.9): the 40 anchor promoters — the live
 * supply surface AND the promoter-NPS measurement base. -- */
route("GET", "/api/admin/lois", () => {
  const rows = db.query("SELECT * FROM loi_promoters ORDER BY id").all() as any[];
  const by = (key: "market" | "city" | "segment" | "status") => {
    const out: Record<string, number> = {};
    for (const r of rows) out[r[key]] = (out[r[key]] ?? 0) + 1;
    return out;
  };
  return json({
    total: rows.length,
    by_market: by("market"),
    by_city: by("city"),
    by_segment: by("segment"),
    by_status: by("status"),
    onboarded: rows.filter((r) => r.status === "ONBOARDED").length,
    promoters: rows,
    nps_base: "one survey response per promoter per event — POST /api/admin/nps as the promoter principal",
  });
});

/* -- ops & ledger (admin) -- */

route("GET", "/api/ops/stats", () => {
  const orderStates: Record<string, number> = {};
  for (const row of db.query("SELECT state, COUNT(*) AS c FROM orders GROUP BY state").all() as any[]) orderStates[row.state] = row.c;
  const holds = db.query("SELECT state, COUNT(*) AS c FROM holds GROUP BY state").all() as any[];
  const rails = db.query("SELECT * FROM rails_state").all() as any[];
  const rights = db.query("SELECT status, COUNT(*) AS c FROM admission_rights GROUP BY status").all() as any[];
  const scans = db.query("SELECT result, COUNT(*) AS c FROM scans GROUP BY result").all() as any[];
  const invariants = checkInvariants();
  const tierIntegrity = db
    .query("SELECT id, remaining FROM tiers WHERE remaining < 0")
    .all() as any[];
  const inventory = inventoryIntegrity();
  const seats = seatConservation();
  return json({
    now: now(),
    orders: orderStates,
    holds: Object.fromEntries(holds.map((h) => [h.state, h.c])),
    rails: rails.map((r) => ({ rail: r.rail, intents: r.intents, captures: r.captures, deduped_webhooks: r.deduped_webhooks, rejected_webhooks: r.rejected_webhooks, declines: r.declines })),
    passes: Object.fromEntries(rights.map((r) => [r.status, r.c])),
    gate: Object.fromEntries(scans.map((s) => [s.result, s.c])),
    seats, // v2.7 (row 8): FREE == remaining per seated tier — the standing seat invariant
    ledger: { journal_len: invariants.details.journal_len, invariants },
    jobs: { ticks: jobsHeartbeat.ticks, last_tick_at: new Date(jobsHeartbeat.lastTickAt).toISOString(), alive: Date.now() - jobsHeartbeat.lastTickAt < 3000 },
    engine: {
      hold_ttl_secs: HOLD_TTL_SECS,
      payment_ttl_secs: PAYMENT_TTL_SECS,
      waiting_room_threshold: WAITING_ROOM_THRESHOLD,
      per_token_limit: PER_TOKEN_LIMIT,
      negative_inventory_rows: tierIntegrity.length,
      holds_le_inventory: tierIntegrity.length === 0,
      seat_conservation_ok: seats.conservation_ok, // v2.7: red indicator for the gate review / chaos day
      inventory_integrity: {
        tiers_checked: inventory.tiers_checked,
        violations: inventory.violations.length,
        capacity_consistent: inventory.violations.length === 0, // capacity == saleable + allocated + sold (S3)
      },
    },
  });
});

route("GET", "/api/ops/reconciliation", () => json(reconcile()));

/* -- S4 payments at sprint depth (admin) — the acceptance metrics -- */

/** The S4 evidence endpoint: engine-measured webhook→ISSUED latency
 * percentiles (acceptance ≤ 5s), replay audit (exactly one payment_captured
 * ledger entry per captured intent), delayed-confirmation cohort (MoMo honored
 * inside the pending window), late-money outcomes (captured + auto-refunded,
 * zero rights), and the standing rails counters. Everything is derived from
 * the projections the engine itself wrote — no caller-supplied numbers. */
function latencyStats(xs: number[]): { n: number; p50: number; p95: number; p99: number; max: number } {
  if (!xs.length) return { n: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  const s = [...xs].sort((a, b) => a - b);
  const at = (p: number) => s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
  return { n: s.length, p50: at(50), p95: at(95), p99: at(99), max: s[s.length - 1] };
}

route("GET", "/api/admin/pay-metrics", () => {
  const rails = db.query("SELECT * FROM rails_state ORDER BY rail").all() as any[];
  const captured = db
    .query("SELECT i.rail AS rail, i.id AS intent_id, i.order_id, i.capture_latency_ms, i.late_money, i.created_at, i.webhook_received_at, i.attempt FROM intents i WHERE i.state = 'CAPTURED'")
    .all() as { rail: string; intent_id: string; order_id: string; capture_latency_ms: number | null; late_money: number; created_at: string; webhook_received_at: string | null; attempt: number }[];
  const normal = captured.filter((i) => !i.late_money);
  const late = captured.filter((i) => !!i.late_money);
  const delayedMs = (i: { created_at: string; webhook_received_at: string | null }) =>
    i.webhook_received_at ? new Date(i.webhook_received_at).getTime() - new Date(i.created_at).getTime() : 0;
  const delayed = normal.filter((i) => delayedMs(i) >= 3000);
  // replay audit: payment_captured ledger events grouped by intent — every
  // captured intent must have EXACTLY one (dedup + commit guards)
  const replayRows = db
    .query("SELECT json_extract(payload_json, '$.intent_id') AS intent_id, COUNT(*) AS n FROM ledger_events WHERE kind = 'payment_captured' GROUP BY intent_id")
    .all() as { intent_id: string; n: number }[];
  const multiEntry = replayRows.filter((r) => r.n > 1);
  // late money: every late capture must carry its auto-refund, and zero rights
  const lateOrderIds = late.map((i) => i.order_id);
  const lateRights = lateOrderIds.length
    ? (db.query(`SELECT COUNT(*) AS c FROM admission_rights WHERE order_id IN (${lateOrderIds.map(() => "?").join(",")})`).get(...lateOrderIds) as { c: number }).c
    : 0;
  const lateRefunds = db
    .query("SELECT COUNT(*) AS c FROM ledger_events WHERE kind = 'refund_issued' AND json_extract(payload_json, '$.reason') LIKE 'late_money%'")
    .get() as { c: number };
  const invariants = checkInvariants();
  const recon = reconcile();
  return json({
    budget_ms: 5000, // webhook→ISSUED ≤ 5s (S4 acceptance)
    rails: rails.map((r) => ({
      rail: r.rail, intents: r.intents, captures: r.captures, declines: r.declines,
      deduped_webhooks: r.deduped_webhooks, rejected_webhooks: r.rejected_webhooks,
    })),
    webhook_to_issued: {
      all: latencyStats(normal.map((i) => i.capture_latency_ms ?? 0)),
      paynow: latencyStats(normal.filter((i) => i.rail === "paynow").map((i) => i.capture_latency_ms ?? 0)),
      paystack: latencyStats(normal.filter((i) => i.rail === "paystack").map((i) => i.capture_latency_ms ?? 0)),
      stripe: latencyStats(normal.filter((i) => i.rail === "stripe").map((i) => i.capture_latency_ms ?? 0)),
      paypal: latencyStats(normal.filter((i) => i.rail === "paypal").map((i) => i.capture_latency_ms ?? 0)),
      within_budget: normal.every((i) => (i.capture_latency_ms ?? 0) <= 5000),
    },
    delayed_momo: {
      // confirmations that landed ≥ 3s after the intent (EcoCash-style) and
      // were still HONORED: intent CAPTURED, latency inside the 5s budget.
      // The cohort SIZE is the harness's to assert; the engine reports what it
      // actually honored and how fast each confirmation processed once landed.
      count: delayed.length,
      delays_ms: latencyStats(delayed.map((i) => delayedMs(i))),
      confirm_latency: latencyStats(delayed.map((i) => i.capture_latency_ms ?? 0)),
      confirm_within_budget: delayed.every((i) => (i.capture_latency_ms ?? 0) <= 5000),
    },
    replay_audit: {
      captured_intents: replayRows.length,
      ledger_entries: replayRows.reduce((a, r) => a + r.n, 0),
      exactly_one_each: multiEntry.length === 0,
      multi_entry_intents: multiEntry,
    },
    late_money: {
      count: late.length,
      auto_refunded: lateRefunds.c >= late.length,
      rights_issued: lateRights, // must be ZERO — a reclaimed seat is never double-issued
      orders_reversed: lateOrderIds.length
        ? (db.query(`SELECT COUNT(*) AS c FROM orders WHERE state = 'REVERSED' AND id IN (${lateOrderIds.map(() => "?").join(",")})`).get(...lateOrderIds) as { c: number }).c
        : 0,
    },
    retries: {
      // decline → same-rail retry must mint a FRESH provider transaction
      multi_attempt_intents: (db.query("SELECT COUNT(*) AS c FROM (SELECT order_id, rail, COUNT(*) AS n FROM intents GROUP BY order_id, rail HAVING n > 1)").get() as { c: number }).c,
    },
    s5: {
      // 4/4 rails conformance: every named rail with at least one capture,
      // each within the webhook→ISSUED budget (engine-measured)
      rails_conformance: {
        rails: ["paynow", "paystack", "stripe", "paypal"].map((rail) => ({
          rail,
          captured_intents: normal.filter((i) => i.rail === rail).length,
          p95_ms: latencyStats(normal.filter((i) => i.rail === rail).map((i) => i.capture_latency_ms ?? 0)).p95,
          within_budget: normal.filter((i) => i.rail === rail).every((i) => (i.capture_latency_ms ?? 0) <= 5000),
        })),
        all_four: (["paynow", "paystack", "stripe", "paypal"] as const).every((rail) => normal.some((i) => i.rail === rail)) &&
          normal.every((i) => (i.capture_latency_ms ?? 0) <= 5000),
      },
      // refunds at sprint depth — all from the projection the refund core
      // wrote inside the money transaction, nothing caller-supplied
      refunds: (() => {
        const rows = db.query(
          "SELECT source, state, COUNT(*) AS n, COALESCE(SUM(amount_minor),0) AS sum FROM refunds GROUP BY source, state",
        ).all() as { source: string; state: string; n: number; sum: number }[];
        const by = (source: string) => rows.filter((r) => r.source === source).reduce((a, r) => a + r.n, 0);
        const settled = rows.filter((r) => r.state === "SETTLED").reduce((a, r) => a + r.n, 0);
        const total = rows.reduce((a, r) => a + r.n, 0);
        const sumRefunds = rows.reduce((a, r) => a + r.sum, 0);
        const partial = (db.query("SELECT COUNT(*) AS c FROM refunds WHERE partial = 1").get() as { c: number }).c;
        return {
          issued: total,
          settled,
          platform: by("PLATFORM"),
          external: by("EXTERNAL"),
          late_money: by("LATE_MONEY"),
          partial,
          sum_refunded_minor: sumRefunds,
        };
      })(),
      // VAT/WHT splits to the cent — the exactness proof over posted facts
      splits: splitsExactness(),
      // daily three-way recon: live day verdicts + the immutable run history
      recon_daily: (() => {
        const days = reconDays();
        const runs = db.query("SELECT run_id, day, ok, triggered_by, filed_at FROM recon_runs ORDER BY filed_at DESC LIMIT 8").all() as any[];
        return {
          days: days.map((day) => ({ day, ok: reconcileDay(day).ok })),
          all_ok: days.every((day) => reconcileDay(day).ok),
          runs: runs.map((r) => ({ run_id: r.run_id, day: r.day, ok: !!r.ok, triggered_by: r.triggered_by, filed_at: r.filed_at })),
        };
      })(),
    },
    invariants: {
      journal_monotonic: invariants.journal_monotonic,
      postings_balanced: invariants.postings_balanced,
      no_negative_balances: invariants.no_negative_balances,
      refunds_within_captured: invariants.refunds_within_captured,
      journal_len: invariants.details.journal_len,
    },
    reconciliation: { ok: recon.ok, discrepancies: recon.discrepancies },
  });
});

/* -- S6 pass + gate metrics (admin; issuance/rotation/revocation + field ops) -- */

route("GET", "/api/admin/pass-metrics", () => {
  // issuance: one admission right per paid ticket, none anywhere else
  const rightsByStatus = db.query("SELECT status, COUNT(*) AS c FROM admission_rights GROUP BY status ORDER BY status").all() as { status: string; c: number }[];
  const issuedTotal = rightsByStatus.reduce((a, r) => a + r.c, 0);
  const paidQtyMismatch = (db.query(
    `SELECT COUNT(*) AS c FROM orders o WHERE o.state = 'PAID_ISSUED' AND (SELECT COUNT(*) FROM admission_rights r WHERE r.order_id = o.id) != o.qty`,
  ).get() as { c: number }).c;
  const rightsOutsidePaid = (db.query(
    `SELECT COUNT(*) AS c FROM admission_rights r JOIN orders o ON o.id = r.order_id WHERE o.state NOT IN ('PAID_ISSUED','REVERSED')`,
  ).get() as { c: number }).c;
  const reversedNotFullyRevoked = (db.query(
    `SELECT COUNT(*) AS c FROM orders o WHERE o.state = 'REVERSED' AND EXISTS (SELECT 1 FROM admission_rights r WHERE r.order_id = o.id AND r.status NOT IN ('REVOKED'))`,
  ).get() as { c: number }).c;

  // rotation: engine-derived over the live seeds — charset, uniqueness in-window
  const seedRows = db.query("SELECT id, holder_seed FROM admission_rights ORDER BY issued_at DESC LIMIT 500").all() as { id: string; holder_seed: string }[];
  const at = new Date();
  const windowCodes = seedRows.map((s) => displayCode(s.holder_seed, at));
  const charsetOk = windowCodes.every((c) => /^[0-9A-Z]{10}$/.test(c));
  const uniqueInWindow = new Set(windowCodes).size === windowCodes.length;

  // revocation: counts by source + the signed snapshot posture
  const revocationRows = db.query("SELECT reason, COUNT(*) AS c FROM revocations GROUP BY reason ORDER BY c DESC").all() as { reason: string; c: number }[];
  const revTotal = revocationRows.reduce((a, r) => a + r.c, 0);
  const revRefundLinked = revocationRows.filter((r) => /refund|late/i.test(r.reason)).reduce((a, r) => a + r.c, 0);
  const snapshot = revocationSnapshot();
  const scansByResult = db.query("SELECT result, COUNT(*) AS c FROM scans GROUP BY result ORDER BY c DESC").all() as { result: string; c: number }[];
  const failClosedScans = scansByResult.filter((r) => r.result === "REJECTED_REVOKED").reduce((a, r) => a + r.c, 0);

  // field ops: devices, batch chains, exceptions, closeout of the freshest event
  const devices = db.query("SELECT id, lane, event_id, seq FROM field_devices ORDER BY bootstrapped_at DESC").all() as { id: string; lane: string; event_id: string; seq: number }[];
  const chains = devices.map((d) => verifyDeviceChain(d.id));
  const batches = (db.query("SELECT COUNT(*) AS c FROM field_batches").get() as { c: number }).c;
  const exceptions = db.query("SELECT status, COUNT(*) AS c FROM field_exceptions GROUP BY status").all() as { status: string; c: number }[];
  const excTotal = exceptions.reduce((a, e) => a + e.c, 0);
  const excOpen = exceptions.find((e) => e.status === "OPEN")?.c ?? 0;
  const posTotal = (db.query("SELECT COUNT(*) AS c, COALESCE(SUM(amount_minor),0) AS sum FROM pos_sales").get() as { c: number; sum: number });
  const paperCount = (db.query("SELECT COUNT(*) AS c FROM scans WHERE classification = 'paper'").get() as { c: number }).c;
  const latestFieldEvent = devices[0]?.event_id ?? null;
  const closeout = latestFieldEvent ? fieldCloseout(latestFieldEvent) : null;

  // the S6 drill's filed record (drill_runs is the immutable evidence vault)
  const s6Run = db.query("SELECT run_id, verdict, started_at, duration_ms, summary FROM drill_runs WHERE drill_id = 'S6' ORDER BY started_at DESC LIMIT 1").get() as
    { run_id: string; verdict: string; started_at: string; duration_ms: number; summary: string } | undefined;

  return json({
    constants: { rotation_window_secs: 30, offline_validity_secs: 600, tolerance_windows: 1, code_len: 10 },
    issuance: {
      by_status: Object.fromEntries(rightsByStatus.map((r) => [r.status, r.c])),
      total: issuedTotal,
      paid_qty_mismatch: paidQtyMismatch, // must be 0: rights == qty on every PAID_ISSUED order
      rights_outside_paid_states: rightsOutsidePaid, // must be 0
      reversed_not_fully_revoked: reversedNotFullyRevoked, // must be 0
    },
    rotation: {
      seeds_checked: seedRows.length,
      charset_ok: charsetOk,
      unique_in_window: uniqueInWindow,
    },
    revocation: {
      total: revTotal,
      refund_linked: revRefundLinked,
      by_reason: revocationRows,
      snapshot: { entries: snapshot.entries.length, valid_until: snapshot.valid_until, signed: snapshot.snapshot_hash.length === 64 },
      fail_closed_scans: failClosedScans,
    },
    gate: { scans_by_result: Object.fromEntries(scansByResult.map((r) => [r.result, r.c])) },
    field: {
      devices: devices.length,
      batches,
      chains_ok: chains.every((c) => c.chain_ok),
      broken_chains: chains.filter((c) => !c.chain_ok).map((c) => c.device_id),
      exceptions: { total: excTotal, open: excOpen, adjudicated: excTotal - excOpen },
      pos_sales: posTotal.c,
      pos_total_minor: posTotal.sum,
      paper_entries: paperCount,
      closeout: closeout ? { ok: closeout.ok, totals: closeout.totals, lanes: closeout.lanes.length } : null,
    },
    s6_drill: s6Run ? { run_id: s6Run.run_id, verdict: s6Run.verdict, started_at: s6Run.started_at, duration_ms: s6Run.duration_ms, summary: s6Run.summary } : null,
  });
});

/* -- S7 promoter-ops metrics (admin; the sprint evidence endpoint) -- */

route("GET", "/api/admin/promoter-metrics", () => {
  const reqByStatus: Record<string, number> = {};
  for (const r of db.query("SELECT status, COUNT(*) AS c FROM comp_requests GROUP BY status").all() as any[]) reqByStatus[r.status] = r.c;
  // dual-control enforcement proof: no ISSUED request exists where the two
  // authorizers are the same user (the engine 409s the attempt — this counts
  // what actually landed)
  const singleAuthorizerIssued = (db
    .query("SELECT COUNT(*) AS c FROM comp_requests WHERE status = 'ISSUED' AND decided_by = requested_by")
    .get() as { c: number }).c;
  const issuedRequests = (db.query("SELECT COUNT(*) AS c FROM comp_requests WHERE status = 'ISSUED'").get() as { c: number }).c;
  const guestsIssued = (db.query("SELECT COUNT(*) AS c FROM door_list_entries").get() as { c: number }).c;
  const compRights = (db.query("SELECT status, COUNT(*) AS c FROM admission_rights WHERE origin != 'ORDER' GROUP BY status").all() as any[]);

  // door-list reconciliation across every event with a door list
  const doorEvents = [...new Set((db.query("SELECT DISTINCT event_id AS e FROM door_list_entries").all() as { e: string }[]).map((r) => r.e))];
  const doorLists = doorEvents.map((eid) => {
    const dl = doorList(eid);
    return {
      event_id: eid,
      title: dl.event.title,
      entries: dl.counts.total,
      checked_in: dl.counts.checked_in,
      expected: dl.counts.expected,
      revoked: dl.counts.revoked,
      tie_out: dl.reconciliation.tie_out,
    };
  });

  // settlement exactness across every event with captures
  const settlement = settlementExactness();

  // live pulse cost (the <5s tick's server side)
  const t0 = performance.now();
  const pulseEvent = db
    .query("SELECT o.event_id AS id FROM orders o JOIN intents i ON i.order_id = o.id WHERE i.state = 'CAPTURED' LIMIT 1")
    .get() as { id: string } | undefined;
  if (pulseEvent) promoterPulse(pulseEvent.id);
  const pulseLatencyMs = Math.round(performance.now() - t0);

  const inventory = inventoryIntegrity();
  const s7Run = db.query("SELECT run_id, verdict, started_at, duration_ms, summary FROM drill_runs WHERE drill_id = 'S7' ORDER BY started_at DESC LIMIT 1").get() as any;

  return json({
    dual_control: {
      requests_by_status: reqByStatus,
      issued: issuedRequests,
      single_authorizer_issued: singleAuthorizerIssued, // must be 0 — two DISTINCT authorizers on every issuance
      guests_issued: guestsIssued,
      comp_rights_by_status: Object.fromEntries(compRights.map((r) => [r.status, r.c])),
    },
    door_lists: {
      events: doorLists.length,
      tie_out_all: doorLists.every((d) => d.tie_out),
      lists: doorLists,
    },
    settlement: {
      events_checked: settlement.events_checked,
      exact: settlement.exact,
      identity_ok: settlement.identity_ok,
      all_exact: settlement.events_checked > 0 && settlement.exact === settlement.events_checked && settlement.identity_ok === settlement.events_checked,
      drift: settlement.drift,
    },
    tick: {
      pulse_latency_ms: pulseLatencyMs,
      dashboard_poll_interval_ms: 3000,
      budget_ms: 5000, // view 8: live sales tick <5s (poll 3s + pulse latency)
    },
    inventory: {
      tiers_checked: inventory.tiers_checked,
      violations: inventory.violations.length,
      capacity_consistent: inventory.violations.length === 0,
    },
    s7_drill: s7Run ? { run_id: s7Run.run_id, verdict: s7Run.verdict, started_at: s7Run.started_at, duration_ms: s7Run.duration_ms, summary: s7Run.summary } : null,
  });
});

/* -- G7 operations drills (admin; runbook-determined, view 24 gate 7) -- */

route("GET", "/api/ops/drills", () => {
  const runs = db.query("SELECT * FROM drill_runs ORDER BY started_at DESC LIMIT 24").all() as any[];
  const history = runs.slice(0, 12).map((r) => ({
    run_id: r.run_id,
    drill_id: r.drill_id,
    verdict: r.verdict,
    summary: r.summary,
    duration_ms: r.duration_ms,
    started_at: r.started_at,
    steps: JSON.parse(r.steps_json) as { name: string; status: string; detail: string; ms: number }[],
  }));
  const drills = DRILL_CATALOG.map((c) => {
    const last = runs.find((r) => r.drill_id === c.id);
    return {
      ...c,
      last_run: last ? { run_id: last.run_id, verdict: last.verdict, started_at: last.started_at, duration_ms: last.duration_ms } : null,
    };
  });
  return json({ drills, history });
});

route("POST", "/api/ops/drills/:id/run", async ({ params }) => {
  const id = params.id.toUpperCase();
  if (!DRILL_CATALOG.some((d) => d.id === id)) return err("NOT_FOUND", `unknown drill '${id}' — the live catalog is GET /api/ops/drills`, 404);
  const report = await runDrill(id);
  return json({ report }, report.verdict === "PASS" ? 201 : 200);
});

route("GET", "/api/ledger/journal", ({ url }) => {
  // S5 read-path filters for harness/auditor precision: ?intent_id= slices a
  // payment's events by its intent (the capture lookup);
  // ?payment_id= slices the money events of one payment (accrual + reversal
  // + refunds). No filters = the full journal, unchanged.
  // GA-scale (2026-11-22): ?limit=N returns the LAST N events (tail view —
  // the ops console's journal strip). At 104k+ events the unfiltered call
  // is an unbounded read; consumers that want the tail must ask for it.
  // v2.4 (2026-11-23): ?order_id= slices ONE order's economic history
  // (hold → commit → capture → accrual) — the corporate invoice's audit
  // trail, capped at the last 60 events for that order.
  const intentId = url.searchParams.get("intent_id");
  const paymentId = url.searchParams.get("payment_id");
  const orderId = url.searchParams.get("order_id");
  const limit = Number(url.searchParams.get("limit") ?? 0);
  const events = (
    intentId
      ? db.query("SELECT * FROM ledger_events WHERE json_extract(payload_json, '$.intent_id') = ? ORDER BY seq").all(intentId)
      : paymentId
        ? db.query("SELECT * FROM ledger_events WHERE json_extract(payload_json, '$.payment_id') = ? ORDER BY seq").all(paymentId)
        : orderId
          ? db.query(
              `SELECT * FROM ledger_events
               WHERE json_extract(payload_json, '$.order_id') = ?
                  OR json_extract(payload_json, '$.intent_id') IN (SELECT id FROM intents WHERE order_id = ?)
                  OR json_extract(payload_json, '$.payment_id') IN (
                       SELECT json_extract(payload_json, '$.payment_id') FROM ledger_events
                       WHERE json_extract(payload_json, '$.intent_id') IN (SELECT id FROM intents WHERE order_id = ?)
                     )
               ORDER BY seq DESC LIMIT 80`,
            )
              .all(orderId, orderId, orderId)
              .reverse()
          : limit > 0
            ? db.query("SELECT * FROM ledger_events ORDER BY seq DESC LIMIT ?").all(limit).reverse()
            : db.query("SELECT * FROM ledger_events ORDER BY seq").all()
  ) as any[];
  const out = events.map((e) => ({
    seq: e.seq,
    event_key: e.event_key,
    kind: e.kind,
    payload: JSON.parse(e.payload_json),
    postings: db.query("SELECT account, dr, cr FROM ledger_postings WHERE event_seq = ?").all(e.seq),
    created_at: e.created_at,
  }));
  return json({ journal: out });
});

route("GET", "/api/ledger/replay", () => json({ balances: replay(), invariants: checkInvariants() }));

route("POST", "/api/admin/reseed", () => {
  seed();
  // task 2-a: a destructive reseed recreates the accepted commerce catalog
  // with NULL publication_status — re-run the presence-guarded compatibility
  // backfill (non-DRILL → PUBLISHED) so a reseed cannot delist the catalog.
  backfillEventsPublication();
  return json({ reseeded: true });
});

route("POST", "/api/admin/refund", ({ body }) => {
  // S5: the platform refund path rides the shared refund core (rails.ts) —
  // full refunds by default, PARTIAL via amount_minor with pro-rata
  // compensating lines to the cent (VAT/WHT reverse exactly); Σ refunds ≤
  // captured stays enforced at the ledger boundary (D4's 409 contract).
  const amountIn = body?.amount_minor;
  const hasAmount = amountIn !== undefined && amountIn !== null && Number.isInteger(Number(amountIn)) && Number(amountIn) > 0;
  const res = issueRefund({
    payment_id: String(body?.payment_id ?? ""),
    ...(hasAmount ? { amount_minor: Number(amountIn) } : {}),
    reason: String(body?.reason ?? "ops refund"),
    source: "PLATFORM",
  });
  if (!res.ok) {
    const status = res.error === "PAYMENT_NOT_FOUND" ? 404 : res.error === "REFUND_EXCEEDED" ? 409 : 500;
    return err(res.error, res.message, status);
  }
  return json({
    refund_id: res.refund_id,
    amount: res.amount_minor,
    compensating_event: res.reversal_lines.length > 0,
    reversal_lines: res.reversal_lines,
    reversal_sum: res.reversal_lines.reduce((a, l) => a + l.amount, 0),
    rights_revoked: res.rights_revoked,
    order_state: res.order_state,
    state: "ISSUED", // money-out rows landed atomically; the rail's signed refund webhook stamps SETTLED
  });
});

/* -- health -- */

/* Build/version identification (TH-CATALOG-INGEST-UX-01 §1 — deployment
 * reconciliation): the engine reports WHICH build it runs, so a published
 * runtime can be identified from the outside instead of guessed. Source
 * precedence: BUILD_SHA env (the deploy pipeline sets it) → build-info.json
 * at the repo root (write-build-info.ts, run before every build/deploy) →
 * "dev" (a bare sandbox run). */
const BUILD_INFO = (() => {
  const fromEnv = process.env.BUILD_SHA ?? "";
  if (fromEnv) {
    return { sha: fromEnv, branch: process.env.BUILD_BRANCH ?? "", built_at: process.env.BUILD_TIME ?? "", source: "env" as const };
  }
  try {
    const raw = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../build-info.json"), "utf8");
    const info = JSON.parse(raw) as { sha?: string; branch?: string; built_at?: string; source?: string };
    return { sha: info.sha ?? "unknown", branch: info.branch ?? "", built_at: info.built_at ?? "", source: info.source ?? "build-info.json" };
  } catch {
    return { sha: "dev", branch: "", built_at: "", source: "unbuilt-workspace" as const };
  }
})();

const nodeMode = process.env.NODE_ENV;
const healthNodeMode = nodeMode === undefined ? "unset"
  : nodeMode === "development" || nodeMode === "test" || nodeMode === "production" ? nodeMode
  : "other";

route("GET", "/api/health", () =>
  json({
    ok: true,
    service: "tickethive-engine-core",
    port: PORT,
    time: now(),
    build: {
      sha: BUILD_INFO.sha,
      branch: BUILD_INFO.branch || undefined,
      built_at: BUILD_INFO.built_at || undefined,
      source: BUILD_INFO.source,
    },
    runtime: { env: TH_ENV, node_env: healthNodeMode, demo_tokens: DEMO_TOKENS_ENABLED, preview: process.env.TH_PREVIEW_MODE === "1" },
    // TH-OSS-INTEGRATION-01-R2 W0: redacted provider-mode readout (values are
    // mode names only — never secrets) for scripts/oss/doctor.sh and ops.
    providers: {
      partner_webhooks: PARTNER_WEBHOOK_PROVIDER,
      search: SEARCH_PROVIDER,
      mail: MAIL_TRANSPORT,
      ai: AI_PROVIDER,
      map: MAP_PROVIDER,
    },
  }),
);
/* -- S5: daily three-way reconciliation (view 11 RECONCILE) -- */

/** The live per-day index: every settlement day with activity, its per-rail
 * three-way verdict (ledger ↔ PSP ↔ bank, refund-aware), plus the immutable
 * recon_runs history (the daily job + admin-triggered runs). */
route("GET", "/api/admin/recon", () => {
  const days = reconDays().map((day) => {
    const snap = reconcileDay(day);
    return { day, ok: snap.ok, rows: snap.rows, discrepancies: snap.discrepancies };
  });
  const runs = db
    .query("SELECT run_id, day, ok, triggered_by, filed_at, discrepancies_json FROM recon_runs ORDER BY filed_at DESC LIMIT 30")
    .all() as any[];
  return json({
    all_ok: days.every((d) => d.ok),
    days,
    runs: runs.map((r) => ({ run_id: r.run_id, day: r.day, ok: !!r.ok, triggered_by: r.triggered_by, filed_at: r.filed_at, discrepancies: JSON.parse(r.discrepancies_json) })),
    standing: reconcile(),
  });
});

/** File a recon run NOW (the daily job owns completed days; this covers the
 * current day — used by the S5 harness + ops before a reseed so the day's
 * evidence is immutable in recon_runs). */
route("POST", "/api/admin/recon/run", ({ body }) => {
  const day = typeof body?.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.day) ? body.day : now().slice(0, 10);
  const run = fileReconRun(day, "admin");
  return json({ run }, run.ok ? 201 : 200);
});

/** Plant a reconciliation DISCREPANCY fixture (the recon-dry-run discipline,
 * ops/psp-agreements/recon-dry-run-2027-02.md: "a reconciliation that has
 * only ever seen clean data is untested"). A planted PSP CAPTURE row that
 * ties to no ledger fact — the day index must NAME it, not just count it.
 * Planted rows (planted=1) are the only rows the clear endpoint removes;
 * real settlement rows are never deletable. */
route("POST", "/api/admin/recon-plant", ({ body }) => {
  const rail = String(body?.rail ?? "stripe");
  if (!["paynow", "paystack", "stripe", "paypal", "ozow"].includes(rail)) return err("UNKNOWN_RAIL", "unknown rail", 400);
  const amount = Number(body?.amount_minor ?? 100);
  if (!Number.isInteger(amount) || amount <= 0) return err("BAD_AMOUNT", "amount_minor must be a positive integer", 400);
  const day = typeof body?.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.day) ? body.day : now().slice(0, 10);
  const ccy = String(body?.ccy ?? "USD");
  db.run("INSERT INTO psp_report (rail, day, provider_txn_id, gross_minor, fees_minor, net_minor, ccy, kind, planted) VALUES (?,?,?,?,?,?,?,?,?)",
    [rail, day, `PLANTED-${randomBytes(4).toString("hex")}`, amount, 0, amount, ccy, "CAPTURE", 1]);
  return json({ planted: true, rail, day, amount_minor: amount }, 201);
});

/** Remove every planted row — the detection probe's cleanup. Real rows are
 * structurally out of reach (planted=1 is the fixture flag, never set by
 * the capture/refund paths). */
route("POST", "/api/admin/recon-plant/clear", () => {
  const res = db.run("DELETE FROM psp_report WHERE planted = 1");
  return json({ cleared: res.changes });
});

/* -- loadtest fixtures (S1/S3: burst + zero-oversell demos; admin-gated;
 * status DRILL keeps fixtures out of public discovery) -- */

route("POST", "/api/admin/loadtest-event", ({ body }) => {
  const slug = String(body?.slug ?? "burst-arena");
  if (db.query("SELECT 1 FROM events WHERE slug = ?").get(slug)) {
    return err("ALREADY_EXISTS", `fixture '${slug}' exists — POST /api/admin/reseed first for a clean run`, 409);
  }
  const market = body?.market === "ZA" ? "ZA" : "ZW";
  // S5: split depth is fixture-configurable (artist royalty / venue fee
  // basis points) so VAT/WHT-bearing captures are exercised at sprint scale —
  // the harness fixtures carry real shares; defaults preserve S1–S4 behavior.
  const artistBps = Math.max(0, Math.min(9000, Number(body?.artist_share_bps ?? 0) | 0));
  const venueBps = Math.max(0, Math.min(9000, Number(body?.venue_share_bps ?? 0) | 0));
  const tiersIn: { name: string; price_minor: number; remaining: number }[] =
    Array.isArray(body?.tiers) && body.tiers.length
      ? body.tiers.map((t: any) => ({ name: String(t?.name ?? "GA"), price_minor: Number(t?.price_minor ?? 2500), remaining: Number(t?.remaining ?? 1000) }))
      : [{ name: "GA", price_minor: 2500, remaining: 2000 }];
  for (const t of tiersIn) {
    if (!Number.isInteger(t.price_minor) || t.price_minor < 0) return err("BAD_TIER", `tier '${t.name}': price_minor must be a non-negative integer (minor units)`, 400);
    if (!Number.isInteger(t.remaining) || t.remaining < 0) return err("BAD_TIER", `tier '${t.name}': remaining must be a non-negative integer`, 400);
  }
  const id = `evt_lt_${randomBytes(4).toString("hex")}`;
  const zoneId = `zone_lt_${randomBytes(3).toString("hex")}`;
  const tx = db.transaction(() => {
    db.run(`INSERT INTO events (id, slug, title, category, city, country, market, venue, starts_at, organizer, cover, description, currency, status, artist_share_bps, venue_share_bps) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id, slug, String(body?.title ?? "Loadtest Arena"), "drill", market === "ZW" ? "Harare" : "Johannesburg", market, market,
       "Sandbox Arena", "2027-06-01T18:00:00+02:00", "Ops", "/brand/cat-music.png", `Burst fixture '${slug}' — created ${now()}`, market === "ZW" ? "USD" : "ZAR", "DRILL", artistBps, venueBps]);
    db.run("INSERT INTO zones (id, event_id, name) VALUES (?,?,?)", [zoneId, id, "Main"]);
    for (const t of tiersIn) {
      db.run("INSERT INTO tiers (id, event_id, zone_id, name, price_minor, remaining, capacity, per_order_limit) VALUES (?,?,?,?,?,?,?,4)",
        [`tier_lt_${randomBytes(3).toString("hex")}`, id, zoneId, t.name, t.price_minor, t.remaining, t.remaining]);
    }
  });
  tx();
  return json({
    created: {
      id, slug, market,
      artist_share_bps: artistBps, venue_share_bps: venueBps,
      tiers: tiersIn.map((t) => ({ name: t.name, price_minor: t.price_minor, initial: t.remaining, per_order_limit: 4 })),
      total_inventory: tiersIn.reduce((s, t) => s + t.remaining, 0),
    },
  }, 201);
});

/** Per-tier conservation stats for a burst fixture — the zero-oversell math:
 * initial == remaining + sold(holds CONSUMED) + ACTIVE holds + allocated, exactly. */
route("GET", "/api/admin/loadtest-event/:slug", ({ params }) => {
  const row = db.query("SELECT * FROM events WHERE slug = ?").get(params.slug) as any;
  if (!row) return err("NOT_FOUND", "fixture not found", 404);
  const tiers = db.query("SELECT * FROM tiers WHERE event_id = ? ORDER BY price_minor").all(row.id) as any[];
  const out = tiers.map((t) => {
    // sold = seats actually CONSUMED by completed sales (the standing
    // inventoryIntegrity() definition, S3). Order-state approximations break
    // on late-money REVERSED orders: their holds EXPIRED (seats already
    // returned to remaining by the TTL sweep) — counting them as sold
    // double-counts reclaimed seats (found by the S4 fire phase 2026-11-21;
    // refund-after-capture REVERSED orders keep their CONSUMED holds, so
    // this definition stays correct for both).
    const sold = (db.query("SELECT COALESCE(SUM(qty),0) AS c FROM holds WHERE tier_id = ? AND state = 'CONSUMED'").get(t.id) as { c: number }).c;
    const held = (db.query("SELECT COALESCE(SUM(qty),0) AS c FROM holds WHERE tier_id = ? AND state = 'ACTIVE'").get(t.id) as { c: number }).c;
    const allocated = (db.query("SELECT COALESCE(SUM(qty - released),0) AS a FROM allocations WHERE tier_id = ?").get(t.id) as { a: number }).a;
    return {
      tier_id: t.id, name: t.name, remaining: t.remaining,
      capacity: t.capacity ?? t.remaining + sold + held + allocated,
      sold_qty: sold, held_qty: held, allocated_qty: allocated,
      negative_remaining: t.remaining < 0,
    };
  });
  const orders: Record<string, number> = {};
  for (const r of db.query("SELECT state, COUNT(*) AS c FROM orders WHERE event_id = ? GROUP BY state").all(row.id) as any[]) orders[r.state] = r.c;
  const queue: Record<string, number> = {};
  for (const r of db.query("SELECT state, COUNT(*) AS c FROM queue_tickets WHERE order_id IN (SELECT id FROM orders WHERE event_id = ?) GROUP BY state").all(row.id) as any[]) queue[r.state] = r.c;
  // TTL reclaim evidence (S3): expired holds for this event + the ledger events
  // that restored their seats (hold_expired fires exactly once per hold)
  const ttl = db
    .query(`SELECT COUNT(*) AS n, COALESCE(SUM(h.qty),0) AS qty, MIN(h.expires_at) AS first_at, MAX(h.expires_at) AS last_at
            FROM holds h WHERE h.event_id = ? AND h.state = 'EXPIRED'`)
    .get(row.id) as { n: number; qty: number; first_at: string | null; last_at: string | null };
  const ttlLedger = (db
    .query(`SELECT COUNT(*) AS n FROM ledger_events e
            WHERE e.kind = 'hold_expired' AND e.event_key IN (SELECT 'hold_expired:' || id FROM holds WHERE event_id = ?)`)
    .get(row.id) as { n: number }).n;
  const invariants = checkInvariants();
  const invariantsOk = invariants.journal_monotonic && invariants.postings_balanced && invariants.no_negative_balances && invariants.refunds_within_captured;
  return json({
    slug: row.slug,
    tiers: out,
    orders,
    queue,
    ttl_reclaim: {
      expired_holds: ttl.n, expired_qty: ttl.qty,
      first_expiry_at: ttl.first_at, last_expiry_at: ttl.last_at,
      ledger_hold_expired_events: ttlLedger,
      exactly_once: ttl.n === ttlLedger, // one ledger event per expired hold, no more
    },
    invariants_ok: invariantsOk,
    invariants,
    negative_inventory_rows: out.filter((t) => t.negative_remaining).length,
  });
});

/* -- Amendment 01 (founder sign-off pending): the partner & platform API
 * program — key management, outbound webhook subscriptions + deliveries,
 * the MCP endpoint and the PUBLIC status surface. Management = staff;
 * the sink (a receiver — unauthenticated by design, like the provider
 * webhooks), the status page and /api/mcp (auth inside: partner key OR
 * bearer) are public surfaces. -- */

route("GET", "/api/partners/keys", () => json(listPartnerKeys()));

route("POST", "/api/partners/keys", ({ body, user }) => {
  const res = issuePartnerKey(user ?? { id: "anon" }, {
    name: body?.name,
    scopes: Array.isArray(body?.scopes) ? body.scopes : undefined,
    rate_limit_per_min: body?.rate_limit_per_min,
  });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json({ key: res.key }, 201);
});

route("POST", "/api/partners/keys/:id/revoke", ({ params }) => {
  const res = revokePartnerKey(params.id);
  if (!res.ok) return err(res.code, res.message, res.status);
  return json({ revoked: res.revoked });
});

route("GET", "/api/partners/keys/:id/usage", ({ params }) => {
  const usage = partnerKeyUsage(params.id);
  if (!usage) return err("NOT_FOUND", "key not found", 404);
  return json(usage);
});

route("GET", "/api/partners/webhooks/subscriptions", () => json(listWebhookSubscriptions()));

route("POST", "/api/partners/webhooks/subscriptions", ({ body, user }) => {
  const res = createWebhookSubscription(user ?? { id: "anon" }, {
    name: body?.name,
    url: body?.url,
    events: Array.isArray(body?.events) ? body.events : [],
  });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json({ subscription: res.subscription }, 201);
});

route("POST", "/api/partners/webhooks/subscriptions/:id/toggle", ({ params, body }) => {
  const res = toggleWebhookSubscription(params.id, !!body?.active);
  if (!res.ok) return err(res.code, res.message, res.status);
  return json({ id: res.id, active: res.active });
});

route("GET", "/api/partners/webhooks/deliveries", ({ url }) =>
  json(listWebhookDeliveries(Number(url.searchParams.get("limit") ?? 30))));

route("POST", "/api/partners/webhooks/test", async ({ body }) => {
  const sub = db.query("SELECT id, active FROM webhook_subscriptions WHERE id = ?").get(String(body?.subscription_id ?? "")) as any;
  if (!sub) return err("NOT_FOUND", "subscription not found", 404);
  if (!sub.active) return err("SUBSCRIPTION_PAUSED", "subscription is paused — resume it first", 409);
  const fired = await emitPartnerEvent("webhook.test", {
    note: String(body?.note ?? "partner test event — a signed delivery from the sandbox engine"),
    subscription_id: sub.id,
  });
  return json({ fired }, 201);
});

route("GET", "/api/partners/webhooks/verify/:id", ({ params }) => {
  const v = verifyDelivery(params.id);
  if (!v) return err("NOT_FOUND", "delivery not found", 404);
  return json(v);
});

/** The first-party sink — the in-sandbox partner receiver. Unauthenticated
 * BY DESIGN (it is what an external partner endpoint looks like): records
 * the raw headers + body that landed, proving real HTTP delivery. */
route("POST", "/api/partners/webhooks/sink", ({ req, body }) =>
  json(recordSinkDelivery(Object.fromEntries(req.headers.entries()), body)));

/** The public status surface (the TM API status page row, view 12): engine
 * liveness, the 1s-jobs heartbeat, per-rail webhook wall counters, channel
 * and partner-program counts. Public — external monitors may poll it. */
route("GET", "/api/partners/status", () => {
  const rails = db.query("SELECT rail, captures, declines, deduped_webhooks, rejected_webhooks FROM rails_state ORDER BY rail").all();
  const channels = db.query("SELECT channel, COUNT(*) AS sessions FROM channel_sessions GROUP BY channel").all() as any[];
  const jobsAlive = Date.now() - jobsHeartbeat.lastTickAt < 5000;
  return json({
    service: "tickethive-engine-core",
    ok: jobsAlive,
    time: now(),
    jobs: { alive: jobsAlive, ticks: jobsHeartbeat.ticks, last_tick_at: new Date(jobsHeartbeat.lastTickAt).toISOString() },
    webhook_wall: rails,
    channels: channels.map((c) => ({ channel: c.channel, sessions: c.sessions })),
    partner_program: partnerProgramStats(),
  });
});

/** The MCP endpoint (amendment 01 §2.4) — the agentic-commerce surface.
 * Auth inside: a partner API key (rate-counted per key) OR a bearer
 * session. Read-only discovery tools; agents initialize per request. */
route("POST", "/api/mcp", ({ req, body, user }) => {
  const apiKey = req.headers.get("x-api-key");
  if (apiKey) {
    const gate = gatePartnerKey(apiKey, "POST", "/api/mcp");
    if (!gate.ok) return err(gate.code, gate.message, gate.status);
  } else if (!user) {
    return err("MCP_AUTH_REQUIRED", "POST /api/mcp requires a partner API key (x-api-key) or a bearer session token", 401);
  }
  const res = handleMcp(body);
  if (res.body === null) return new Response(null, { status: res.status });
  return new Response(JSON.stringify(res.body), { status: res.status, headers: { "content-type": "application/json" } });
});
route("GET", "/api/mcp", () =>
  err("MCP_POST_ONLY", "the MCP streamable endpoint is POST-only (JSON-RPC 2.0) — agents initialize per request", 405));

/* -- Amendment 02 (founder sign-off pending): corporate client administration
 * — client accounts + NET-terms invoice orders. Read = staff; create,
 * settle (the written bank-reference attestation) and cancel = admin. -- */

route("GET", "/api/clients", ({ url }) => {
  const id = url.searchParams.get("id");
  if (id) {
    const detail = clientDetail(id);
    if (!detail) return err("NOT_FOUND", "client not found", 404);
    return json(detail);
  }
  return json(listClients());
});

route("POST", "/api/clients", ({ body, user }) => {
  const res = createClient(user ?? anonUser, {
    name: body?.name,
    contact_name: body?.contact_name,
    contact_email: body?.contact_email,
    contact_phone: body?.contact_phone,
    market: body?.market,
    segment: body?.segment,
    account_manager: body?.account_manager,
  });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json({ client: res.client }, 201);
});

route("GET", "/api/clients/orders", ({ url }) => json(listCorporateOrders(60, url.searchParams.get("client_id") ?? undefined)));

route("POST", "/api/clients/orders", ({ body, user }) => {
  const res = createCorporateOrder(user ?? anonUser, {
    client_id: body?.client_id,
    slug: body?.slug,
    tier_id: body?.tier_id,
    qty: body?.qty,
    po_number: body?.po_number,
    terms_days: body?.terms_days,
  });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json({ order: res.order, quote: res.quote }, 201);
});

route("POST", "/api/clients/orders/:id/settle", ({ params, body, user }) => {
  const res = settleCorporateInvoice(user ?? anonUser, params.id, { bank_reference: body?.bank_reference });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json({ order: res.order });
});

route("POST", "/api/clients/orders/:id/cancel", ({ params, body, user }) => {
  const res = cancelCorporateInvoice(user ?? anonUser, params.id, { reason: body?.reason });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json({ order: res.order });
});

route("GET", "/api/clients/metrics", () => json(corporateMetrics()));

/* v2.4 corporate AR depth: the relationship record + account lifecycle.
 * Notes are the account-management surface (staff+ — the working console);
 * the status toggle gates invoicing eligibility (admin — the same authority
 * that creates clients). */
route("GET", "/api/clients/notes", ({ url }) => json(clientNotes(url.searchParams.get("client_id") ?? "")));

route("POST", "/api/clients/notes", ({ body, user }) => {
  const res = addClientNote(user ?? anonUser, { client_id: body?.client_id, body: body?.body });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json({ notes: res.notes }, 201);
});

route("POST", "/api/clients/status", ({ body, user }) => {
  const res = setClientStatus(user ?? anonUser, { client_id: body?.client_id, status: body?.status });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json({ client: res.client });
});

/* -- R8/E19 (Account-Manager class): the per-client branded portal (schema
 * v2.11, logic in portal.ts). normalizePath maps every /api/portal/* path to
 * itself and REQUIRED_ROLE carries no /api/portal entry — the routes are
 * public shells by dispatch, then authenticate IN-HANDLER against the hashed
 * portal session (the A7 venue-editor PUT pattern): a portal token is never
 * an AuthUser, so it resolves to no user everywhere else and the standing
 * RBAC matrix answers 403 on staff/admin routes unchanged. The /api/clients/
 * portal-code + brand-accent POSTs ride the existing "POST /api/clients"
 * admin guard; the DELETE has no matrix entry and enforces admin in-handler
 * (auth.ts is a frozen contract). Settle/cancel stay exactly where amendment
 * 02 put them: admin + written bank reference. -- */

route("GET", "/api/portal/brand", ({ url }) => {
  const res = portalBrandCard(url.searchParams.get("id") ?? "");
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value);
});

route("POST", "/api/portal/session", ({ req, ip, body }) => {
  const res = startPortalSession(req, ip, { code: body?.code });
  if (!res.ok) {
    // LR03: the brute-force 429 carries the machine-readable retry window
    if (res.retry_after) {
      return new Response(JSON.stringify({ error: res.code, message: res.message }), {
        status: res.status,
        headers: { "content-type": "application/json", "retry-after": String(res.retry_after) },
      });
    }
    return err(res.code, res.message, res.status);
  }
  return json(res.value);
});

route("POST", "/api/portal/session/end", ({ req }) => {
  const res = endPortalSession(req);
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value);
});

route("GET", "/api/portal/me", ({ req }) => {
  const session = portalSession(req);
  if (!session.ok) return err(session.code, session.message, session.status);
  const client = db.query("SELECT * FROM clients WHERE id = ?").get(session.value.client_id) as any;
  const profile = portalProfile(client);
  return json({ client: profile });
});

route("GET", "/api/portal/orders", ({ req }) => {
  const session = portalSession(req);
  if (!session.ok) return err(session.code, session.message, session.status);
  return json(portalOrders(session.value));
});

route("GET", "/api/portal/orders/:id", ({ req, params }) => {
  const session = portalSession(req);
  if (!session.ok) return err(session.code, session.message, session.status);
  const res = portalOrderDetail(session.value, params.id);
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value);
});

route("POST", "/api/portal/orders", ({ req, body }) => {
  const session = portalSession(req);
  if (!session.ok) return err(session.code, session.message, session.status);
  const res = portalPurchase(session.value, {
    slug: body?.slug,
    tier_id: body?.tier_id,
    qty: body?.qty,
    po_number: body?.po_number,
    terms_days: body?.terms_days,
  });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json({ order: res.order, quote: res.quote }, 201);
});

route("POST", "/api/portal/orders/:id/upgrade", ({ req, params, body }) => {
  const session = portalSession(req);
  if (!session.ok) return err(session.code, session.message, session.status);
  const res = portalUpgrade(session.value, params.id, {
    tier_id: body?.tier_id,
    qty: body?.qty,
    po_number: body?.po_number,
    terms_days: body?.terms_days,
  });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json({ order: res.order, quote: res.quote }, 201);
});

route("POST", "/api/portal/invoices/:id/settle-request", ({ req, params }) => {
  const session = portalSession(req);
  if (!session.ok) return err(session.code, session.message, session.status);
  const res = portalSettleRequest(session.value, params.id);
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value, 201);
});

/* -- admin side of the portal: code issue/regenerate (raw code shown ONCE),
 * revoke, brand accent, and the console's per-client portal overview. The
 * POSTs inherit "POST /api/clients" → admin from the standing matrix; the
 * DELETE enforces admin in-handler (no matrix entry, auth.ts frozen). -- */

route("POST", "/api/clients/:id/portal-code", ({ params, user }) => {
  const res = issuePortalCode(user ?? anonUser, params.id);
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value, 201);
});

route("DELETE", "/api/clients/:id/portal-code", ({ params, user }) => {
  if (!user) return err("UNAUTHORIZED", "admin authentication required", 401);
  if (user.role !== "admin") {
    return err("FORBIDDEN", "role 'admin' required (RBAC matrix, view 14 S1)", 403, { required_role: "admin", your_role: user.role });
  }
  const res = revokePortalCode(user, params.id);
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value);
});

route("POST", "/api/clients/:id/brand-accent", ({ params, body, user }) => {
  const res = setClientBrandAccent(user ?? anonUser, params.id, { accent: body?.accent });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value);
});

route("GET", "/api/clients/portal-overview", () => json(portalOverview()));

/* ---------------- runway — the phase/next-steps surface (Step 2 of 4) ---------------- */

route("GET", "/api/runway", () => json(runwayState()));

route("POST", "/api/runway/decisions", ({ body, user }) => {
  const res = recordDecision(user ?? anonUser, {
    decision_id: body?.decision_id,
    choice: body?.choice,
    note: body?.note,
  });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json({ decision: res.decision }, 201);
});

/* Step 4 of 4 (2026-11-24) — the W4 artifact machinery: one-click,
 * evidence-filing generation. POST runs a family (admin: gathers live engine
 * data, files a dated pack under platform/ops/reports/, appends the honest
 * artifact_runs row); GET returns the latest run + its filed content (staff
 * read — the same posture as the runway itself). */
route("POST", "/api/runway/artifacts/:id/run", ({ body, user, params }) => {
  const res = runArtifact(user ?? anonUser, { artifact_id: params.id, trigger: body?.trigger });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json({ run: res.run, markdown: res.markdown }, 201);
});

route("GET", "/api/runway/artifacts/:id/latest", ({ params }) => {
  const res = latestArtifactRun(params.id);
  if (!res.ok) return err(res.code, res.message, res.status);
  return json({ run: res.run, markdown: res.markdown });
});

/* ---------------- server ---------------- */

/* ---------------- R4: fan accounts & ticket management (routes) ----------------
 *
 * The engine contract (facts E13/E17/E18):
 *  - POST /api/auth/register|login|logout — session issue/revoke; login
 *    failures rate-limited engine-side (5/min per email+IP → 429);
 *  - GET  /api/auth/whoami — {user, favorites, alerts} (registered above);
 *  - favorites / alerts / transfers — session-authenticated, ownership
 *    re-checked in accounts.ts on every call.
 * Public routes by design (register/login must be); everything else 401s
 * without a valid session token. */

route("POST", "/api/auth/register", async ({ body, req }) => {
  const res = await registerFan(req, { email: body?.email, password: body?.password, name: body?.name });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value, 201);
});

route("POST", "/api/auth/login", async ({ body, req, ip }) => {
  const res = await loginFan(req, ip, { email: body?.email, password: body?.password });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value);
});

route("POST", "/api/auth/logout", ({ req, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const res = logoutFan(req);
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value);
});

route("GET", "/api/favorites", ({ user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  return json(listFavorites(user));
});

route("POST", "/api/favorites", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const res = addFavorite(user, body?.event_id);
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value, 201);
});

route("DELETE", "/api/favorites/:event_id", ({ params, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const res = removeFavorite(user, params.event_id);
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value);
});

route("GET", "/api/alerts", ({ user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  return json(listAlerts(user));
});

route("POST", "/api/alerts", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const res = addAlert(user, { event_id: body?.event_id, kind: body?.kind });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value, 201);
});

route("DELETE", "/api/alerts/:id", ({ params, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const res = removeAlert(user, params.id);
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value);
});

route("POST", "/api/transfers", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const res = createTransfer(user, { right_id: body?.right_id, to_phone: body?.to_phone });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value, 201);
});

route("POST", "/api/transfers/claim", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const res = claimTransfer(user, { code: body?.code, phone: body?.phone });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value);
});

route("GET", "/api/transfers", ({ user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  return json(listTransfers(user));
});

/* ---------------- R5: commerce + seller readiness (routes) ----------------
 *
 * The engine contract (facts E15/E16 + E14):
 *  - POST /api/giftcards/issue (auth) — sandbox-funded liability issue (no
 *    external transaction, D-R4 deferred) with the REA posting pair;
 *  - GET  /api/giftcards/mine (auth) — my cards, live balances;
 *  - POST /api/giftcards/redeem (auth) — atomic guarded decrement (never
 *    below 0), named refusals, liability shrinks on the journal;
 *  - GET  /api/giftcards/balance?code= (PUBLIC — the E15 balance check);
 *  - GET  /api/vip + /api/vip/:id (public) + POST /api/vip/:id/reserve
 *    (auth, 10-min TTL hold on the guarded qty counter);
 *  - GET  /api/deals (public) — REAL active promo codes joined to their
 *    events, priced through the same all-in quote the fan pays;
 *  - GET/PUT /api/seller/profile (auth) + the two-deposit verify pair
 *    (auth) — masked storage, 3-strike lock with cooldown (A6 builds the
 *    UI on these; payout EXECUTION stays admin territory, amendment 02). */

route("POST", "/api/giftcards/issue", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const res = issueGiftCard(user, {
    amount_minor: body?.amount_minor,
    ccy: body?.ccy,
    recipient_label: body?.recipient_label,
    event_id: body?.event_id,
  });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value, 201);
});

route("GET", "/api/giftcards/mine", ({ user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  return json(myGiftCards(user));
});

route("POST", "/api/giftcards/redeem", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const res = redeemGiftCard(user, {
    code: body?.code,
    amount_minor: body?.amount_minor,
    order_id: body?.order_id,
  });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value);
});

// PUBLIC by design (E15): possession of the code is the check — masked
// holder + balance + expiry, exactly like a card-network balance page.
route("GET", "/api/giftcards/balance", ({ url }) => {
  const res = giftCardBalance(url.searchParams.get("code") ?? "");
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value);
});

// battery/recon aid: the liability conservation check (journal vs Σ card
// balances) — read-only, no secrets (staff posture via RBAC on normalizePath
// is unnecessary: it names only totals).
route("GET", "/api/giftcards/liability-check", () => json(giftCardLiabilityCheck()));

route("GET", "/api/vip", ({ url }) => json(listVipPackages(url.searchParams.get("event_id"))));

route("GET", "/api/vip/:id", ({ params }) => {
  const res = vipPackageDetail(params.id);
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value);
});

route("POST", "/api/vip/:id/reserve", ({ params, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const res = reserveVipPackage(user, params.id);
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value, 201);
});

route("GET", "/api/deals", () => json(dealsFeed()));

route("GET", "/api/seller/profile", ({ user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  return json(getSellerProfile(user));
});

// PUT body is parsed in-handler (the dispatcher pre-parses POST only).
route("PUT", "/api/seller/profile", async ({ req, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const res = putSellerProfile(user, {
    display_name: body?.display_name,
    tax_status: body?.tax_status,
    tax_reference: body?.tax_reference,
    bank_name: body?.bank_name,
    account_number: body?.account_number,
  });
  if (!res.ok) return err(res.code, res.message, res.status);
  return json(res.value);
});

route("POST", "/api/seller/profile/request-verification", ({ user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const res = requestSellerVerification(user);
  if (!res.ok) return err(res.code, res.message, res.status, res.extra);
  return json(res.value, 201);
});

route("POST", "/api/seller/profile/confirm-verification", ({ body, user }) => {
  if (!user) return err("UNAUTHORIZED", "authentication required", 401);
  const res = confirmSellerVerification(user, { amount1: body?.amount1, amount2: body?.amount2 });
  if (!res.ok) return err(res.code, res.message, res.status, res.extra);
  return json(res.value);
});

/* ---------------- catalogue API (TH-CATALOG-INGEST-UX-01-LR01-R2, task 2-b) ----------------
 * Agent D's route registrations — the 22 /api/catalog/* handlers (reads,
 * import preview/accept/reconcile, outreach log, demo candidates) plus the
 * idempotent fixture bootstrap. Registered patterns match auth.ts
 * REQUIRED_ROLE keys EXACTLY (":id" segments), so fetch()'s RBAC guard
 * enforces the staff/admin grants; the bootstrap is presence-guarded on an
 * accepted fixture-r2 run and can never crash the engine. */
import { CATALOG_ROUTES, ensureFixtureBootstrap } from "./catalog/api";
for (const r of CATALOG_ROUTES) route(r.method, r.path, r.handler);
ensureFixtureBootstrap();

/* ---------------- event-draft workflow (TH-WORKSHEET-EVENTS-01-R4) ----------------
 * The authorized bridge from organizer worksheets to commerce: APPROVED
 * submissions and authorized registry editions become UNPUBLISHED,
 * organizer-owned event drafts (events + zones + tiers + event_owners —
 * the existing commerce model, fail-closed on the publication axis).
 * Row-level review decisions (staff) and the explicit admin-only publish
 * gate live in the handlers; RBAC grants are in auth.ts. Research-only
 * records stay outside commerce by construction (market_scope + event_
 * authorizations gates inside the conversion). */
import { EVENT_DRAFT_ROUTES } from "./catalog/event-drafts";
for (const r of EVENT_DRAFT_ROUTES) route(r.method, r.path, r.handler);

/* TH-EVENT-IMPORT-UX-01 (R4-LR02): the ORGANIZER Event Import & Correction
 * Center — a dedicated, ownership-scoped, data-minimized surface. RBAC
 * floor is promoter (auth.ts); ownership (event_owners row or the
 * submitting email) is re-enforced in every handler, and responses are
 * allowlisted business objects (no internals — see organizer-center.ts). */
import { ORGANIZER_CENTER_ROUTES } from "./catalog/organizer-center";
for (const r of ORGANIZER_CENTER_ROUTES) route(r.method, r.path, r.handler);

/* ---------------- public stakeholder submissions (TH-CATALOG-INGEST-UX-01) ----------------
 * The five-path submission surface (organizer event · promoter tour ·
 * venue/fixture schedule · partner program · public recommendation) plus
 * the reviewer (BOH) queue. PUBLIC routes (/api/submissions/*) ride the
 * same-origin proxy and carry their own security posture in the handlers
 * (rate windows, manage-token possession, hashed+expiring verification
 * tokens, attachment sniffing) — they are NOT under the /api/catalog
 * default-deny prefix, exactly like the other fan-facing endpoints.
 * REVIEWER routes (/api/catalog/submissions/*) are default-deny with
 * explicit grants in auth.ts (reads staff; VERIFIED/APPROVED_FOR_PUBLICATION
 * and identity linkage enforced admin-only in the handler). Write boundary:
 * this module never touches events/tiers/orders — an approved submission
 * authorizes, it does not publish. */
import { SUBMISSION_ROUTES, SUBMISSION_REVIEW_ROUTES, ensureSubmissionBootstrap } from "./submissions/api";
for (const r of [...SUBMISSION_ROUTES, ...SUBMISSION_REVIEW_ROUTES]) route(r.method, r.path, r.handler);
ensureSubmissionBootstrap();

/* ---------------- server (the listener) ---------------- */

const server = Bun.serve({
  hostname: process.env.TH_ENGINE_HOST,
  port: PORT,
  async fetch(req, srv) {
    /* TH-SOURCE-CONVERGENCE-01 (2026-11-27): the DIRECT peer address is
     * captured ONCE and feeds BOTH accepted contracts — LR05's ctx.ip +
     * rate-limit clientIp (ENGINE_TRUSTED_PROXIES) and LR03 §3's socket
     * registry (noteRequestSocket / ctx.remoteAddr / TH_TRUSTED_PROXY_DEPTH). */
    const remoteAddr = (() => {
      try {
        return ((srv as any).requestIP?.(req) as { address?: string } | null | undefined)?.address ?? null;
      } catch {
        return null; /* requestIP unavailable on this runtime — fail closed */
      }
    })();
    noteRequestSocket(req, remoteAddr);
    const ip = remoteAddr ?? "local";
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST, OPTIONS" } });
    // Amendment 01: the partner-key gate on the PUBLIC discovery surface — a
    // presented x-api-key takes the per-key rate limit + counters (unknown
    // 401 · revoked 401 · scope 403 · over-quota 429). Anonymous and bearer
    // callers are untouched — the in-app journey keeps working keylessly.
    const apiKey = req.headers.get("x-api-key");
    if (
      apiKey &&
      ((req.method === "GET" && (url.pathname === "/api/events" || url.pathname.startsWith("/api/events/"))) ||
        (req.method === "POST" && url.pathname === "/api/pricing/preview"))
    ) {
      const gate = gatePartnerKey(apiKey, req.method, url.pathname);
      if (!gate.ok) return err(gate.code, gate.message, gate.status);
    }
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const match = url.pathname.match(r.pattern);
      if (!match) continue;
      const user = authenticate(req);
      // RBAC guard (view 14 S1 matrix)
      const guardKey = `${req.method} ${normalizePath(url.pathname)}`;
      const guard = checkRole(user ?? { id: "", email: "", name: "", role: "fan" }, guardKey);
      if (!guard.ok) {
        // LR05 (S01): a PRESENTED bearer that resolves to no identity is a
        // 401 (authentication failed — e.g. a disabled demo token), not a
        // 403; absence of any credential stays 403 (authorization).
        const presented = (req.headers.get("authorization") ?? "").toLowerCase().startsWith("bearer ");
        if (presented && !user) {
          return err("UNAUTHORIZED", "credential not accepted in this environment (RBAC matrix, view 14 S1)", 401, { required_role: guard.required, your_role: "anonymous" });
        }
        return err("FORBIDDEN", `role '${guard.required}' required (RBAC matrix, view 14 S1)`, 403, { required_role: guard.required, your_role: user?.role ?? "anonymous" });
      }
      let body: any = null;
      // webhook routes verify the RAW body bytes (signatures) — the request
      // body may only be consumed once, so skip the JSON pre-parse for them
      // (the WhatsApp Cloud API webhook verifies over raw bytes too).
      if (req.method === "POST" && !url.pathname.startsWith("/api/webhooks/") && !url.pathname.startsWith("/api/channels/whatsapp/webhook")) {
        try {
          body = await req.json();
        } catch {
          body = {};
        }
      }
      const ctx: Ctx = { url, req, body, user, routeKey: guardKey, params: extractParams(r.path, url.pathname), ip, remoteAddr: requestSocket(req) };
      return await r.handler(ctx);
    }
    return err("NOT_FOUND", `no route for ${req.method} ${url.pathname}`, 404);
  },
});

/** Map a concrete path to its guarded route key (e.g. /api/orders/x → none). */
function normalizePath(path: string): string {
  if (path.startsWith("/api/pos")) return "/api/pos";
  if (path.startsWith("/api/promoter/allocations")) return "/api/promoter/allocations";
  if (path.startsWith("/api/promoter")) return "/api/promoter/events";
  if (path.startsWith("/api/gate/scans")) return "/api/gate/scans";
  if (path.startsWith("/api/gate/scan")) return "/api/gate/scan";
  if (path.startsWith("/api/gate/revocations")) return "/api/gate/revocations";
  if (path.startsWith("/api/field/bootstrap")) return "/api/field/bootstrap";
  if (path.startsWith("/api/field/sync")) return "/api/field/sync";
  if (path.startsWith("/api/field/closeout")) return "/api/field/closeout";
  if (path.startsWith("/api/field/exceptions")) return "/api/field/exceptions";
  if (path.startsWith("/api/ops/stats")) return "/api/ops/stats";
  if (path.startsWith("/api/ops/reconciliation")) return "/api/ops/reconciliation";
  if (path.startsWith("/api/ops/drills/")) return "/api/ops/drills/run";
  if (path === "/api/ops/drills") return "/api/ops/drills";
  if (path.startsWith("/api/ledger/journal")) return "/api/ledger/journal";
  if (path.startsWith("/api/ledger/replay")) return "/api/ledger/replay";
  if (path.startsWith("/api/admin/reseed")) return "/api/admin/reseed";
  if (path.startsWith("/api/admin/refund")) return "/api/admin/refund";
  if (path.startsWith("/api/admin/recon/run")) return "/api/admin/recon/run";
  if (path.startsWith("/api/admin/recon-plant")) return "/api/admin/recon-plant";
  if (path.startsWith("/api/admin/recon")) return "/api/admin/recon";
  if (path.startsWith("/api/admin/loadtest-event")) return "/api/admin/loadtest-event";
  if (path.startsWith("/api/admin/payout-metrics")) return "/api/admin/payout-metrics";
  if (path.startsWith("/api/admin/fraud-metrics")) return "/api/admin/fraud-metrics";
  if (path.startsWith("/api/admin/fraud-queue")) return "/api/admin/fraud-queue";
  if (path.startsWith("/api/admin/fraud-review")) return "/api/admin/fraud-review";
  if (path.startsWith("/api/promos/validate")) return "/api/promos/validate";
  if (path.startsWith("/api/promos")) return "/api/promos";
  if (path.startsWith("/api/group/orders")) return "/api/group/orders";
  if (path.startsWith("/api/group/shares")) return "/api/group/shares";
  if (path.startsWith("/api/admin/promo-metrics")) return "/api/admin/promo-metrics";
  if (path.startsWith("/api/admin/group-metrics")) return "/api/admin/group-metrics";
  if (path.startsWith("/api/admin/exit-criteria")) return "/api/admin/exit-criteria";
  if (path.startsWith("/api/admin/nps")) return "/api/admin/nps";
  if (path.startsWith("/api/ops/monitor/probe")) return "/api/ops/monitor/probe";
  if (path.startsWith("/api/ops/oncall")) return "/api/ops/oncall";
  if (path.startsWith("/api/admin/lois")) return "/api/admin/lois";
  if (path.startsWith("/api/admin/verify-gates")) return "/api/admin/verify-gates";
  if (path.startsWith("/api/admin/payouts")) return "/api/admin/payouts";
  if (path.startsWith("/api/channels/session")) return "/api/channels/session";
  if (path.startsWith("/api/channels/metrics")) return "/api/channels/metrics";
  // Step 4 of 4: the artifact machinery — run (admin) vs latest (staff).
  if (path.startsWith("/api/runway/artifacts/")) {
    if (path.endsWith("/run")) return "/api/runway/artifacts/run";
    if (path.endsWith("/latest")) return "/api/runway/artifacts/latest";
    return path;
  }
  // Amendments 01 + 02: the partner program + corporate consoles.
  // Unguarded BY DESIGN: /api/partners/webhooks/sink (a partner receiver),
  // /api/partners/status (the public status page) and /api/mcp (auth inside).
  if (path.startsWith("/api/clients/metrics")) return "/api/clients/metrics";
  if (path.startsWith("/api/clients/notes")) return "/api/clients/notes";
  if (path.startsWith("/api/clients/status")) return "/api/clients/status";
  if (path.startsWith("/api/clients/orders")) {
    if (path.endsWith("/settle")) return "/api/clients/orders/settle";
    if (path.endsWith("/cancel")) return "/api/clients/orders/cancel";
    return "/api/clients/orders";
  }
  if (path.startsWith("/api/clients")) return "/api/clients";
  if (path.startsWith("/api/partners/keys")) return path.endsWith("/revoke") ? "/api/partners/keys/revoke" : "/api/partners/keys";
  if (path.startsWith("/api/partners/webhooks/subscriptions")) return "/api/partners/webhooks/subscriptions";
  if (path.startsWith("/api/partners/webhooks/test")) return "/api/partners/webhooks/test";
  if (path.startsWith("/api/partners/webhooks/verify")) return "/api/partners/webhooks/verify";
  if (path.startsWith("/api/partners/webhooks/deliveries")) return "/api/partners/webhooks/deliveries";
  return path;
}

seedIfEmpty();
// task 2-a: a FRESH database seeds its accepted commerce catalog AFTER db.ts's
// module-load backfill already ran — re-run the presence-guarded compatibility
// rule so fresh boots mark the seeded non-DRILL catalog PUBLISHED (zero
// delisting). No-op on the live DB (no NULL publication_status rows remain).
backfillEventsPublication();
// P2-S7: the demo codes land idempotently on the LIVE events (no destructive
// reseed — INSERT OR IGNORE on the UNIQUE code; fresh DBs get them here too)
ensureDemoPromoCodes();
// v2.4: the corporate demo book (idempotent — real paths only; the fresh-boot
// wipe that followed the failed platform deploy left the console empty)
ensureCorporateDemoData();
// R5: the commerce demo fixtures — idempotent on the UNIQUE code/id (demo
// gift cards: one partially redeemed, one near expiry, one lapsed; demo VIP
// packages on the live anchor events incl. the qty-1 sold-out path)
ensureDemoGiftCards();
ensureDemoVipPackages();
// THE v2.2 battery catch (D1/CD1 at-rest, 2026-11-24): the group hold path
// shipped without its hold_placed inventory posting for a few hours — the
// journal is healed by appending the FACTS (each hold really moved its seats;
// keyed by hold_id, idempotent). Never hand-edited; appended, like every fix.
{
  const healed = backfillGroupHoldPlacedEvents();
  if (healed > 0) console.log(`[migrate] hold_placed backfill: ${healed} group hold(s) healed — the v2.2 inventory posting now posts at hold time (the D1/CD1 catch, fixed + journaled)`);
}
console.log(`[engine-core] listening on :${PORT} — TicketHive Phase 0 Track A reference service`);
