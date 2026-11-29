/**
 * Engine-core API client. Browser calls speak ONLY to this app's own origin:
 * `/api/engine/*` is proxied server-side to the engine (route handler at
 * src/app/api/engine/[...path]/route.ts — same server-to-server pattern as
 * engineServer). UID stage 2026-11-23: the previous `?XTransformPort=3021`
 * gateway contract was fragile — any proxy that rewrites query strings, or
 * any deployment without our exact Caddy gateway in front, killed every
 * client engine call while the shell kept rendering (founder screenshot
 * 2026-11-23 12:51). Demo RBAC tokens mirror the seeded users (master plan
 * view 14 S1: fan / promoter / staff / admin).
 */

export type Role = "fan" | "promoter" | "staff" | "admin";

/** The five-market map (P2-S3/S4/S5 — KE · NG · GH joined ZW · ZA, 2026-11-24). */
export type MarketCode = "ZW" | "ZA" | "KE" | "NG" | "GH";

export const MARKET_LABELS: Record<MarketCode, string> = {
  ZW: "Zimbabwe",
  ZA: "South Africa",
  KE: "Kenya",
  NG: "Nigeria",
  GH: "Ghana",
};

/** LR05 (S01, 2026-11-26): the demo tokens are DEV-ONLY. Next inlines
 * process.env.NODE_ENV at build time, so a production build compiles this
 * to empty strings — the demo credentials never ship in the production
 * client bundle (mirrors the engine-side ENGINE_DEMO_TOKENS gate in
 * mini-services/engine-core/src/auth.ts). */
export const ROLE_TOKENS: Record<Role, string> =
  process.env.NODE_ENV === "production"
    ? { fan: "", promoter: "", staff: "", admin: "" }
    : {
        fan: "demo-fan",
        promoter: "demo-promoter",
        staff: "demo-staff",
        admin: "demo-admin",
      };

export class EngineError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function engineFetch<T = any>(
  path: string,
  options: { method?: string; body?: unknown; role?: Role; token?: string } = {}
): Promise<T> {
  const role = options.role ?? "fan";
  const token = options.token ?? ROLE_TOKENS[role];
  /* same-origin: `/api/events?x=1` -> `/api/engine/events?x=1` — the Next
   * route handler forwards to the engine server-to-server (never through a
   * gateway, never cross-origin, nothing for a proxy to break). */
  const [rawPath, rawQuery = ""] = path.split("?");
  const rest = rawPath.replace(/^\/api\b/, "");
  const url = `/api/engine${rest}${rawQuery ? `?${rawQuery}` : ""}`;
  const res = await fetch(url, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    throw new EngineError(data?.error ?? "UNKNOWN", data?.message ?? `HTTP ${res.status}`, res.status);
  }
  return data as T;
}

/* ---------------- types (mirrors engine-core responses) ---------------- */

export interface Tier {
  id: string;
  name: string;
  zone_id: string;
  price_minor: number;
  remaining: number;
  per_order_limit: number;
}

export interface EventSummary {
  id: string;
  slug: string;
  title: string;
  category: string;
  city: string;
  country: MarketCode;
  market: MarketCode;
  venue: string;
  starts_at: string;
  organizer: string;
  cover: string;
  description: string;
  currency: string;
  transfer_enabled: boolean;
  status: string;
  tiers: Tier[];
  from_price: { total_minor: number; rail: string; ccy: string } | null;
  /* ---- R3 discovery axis (TH-DISCOVERY-RELEVANCE-MAP-01) — additive, the
   * engine classifies server-side; every surface consumes the same value. */
  lifecycle?: PublicLifecycle;
  ends_at?: string | null;
  admission_kind?: AdmissionKind;
  date_precision?: string | null;
  series_external_id?: string | null;
  /** event-local IANA zone (local-date math uses this, never viewer locale) */
  timezone_iana?: string | null;
  /** verified announcement instant (the honest "Just announced" order) */
  announced_at?: string | null;
  geo?: { latitude: number; longitude: number; precision: string } | null;
  /** rights-aware presentation: OFFICIAL_ASSET renders cover; TEXT_ONLY
   * renders the typographic identity card (never a generic image, §8). */
  media_mode?: "OFFICIAL_ASSET" | "TEXT_ONLY";
}

/** The public lifecycle vocabulary — mirrors engine discovery/lifecycle.ts. */
export type PublicLifecycle =
  | "UPCOMING"
  | "HAPPENING_NOW"
  | "FINISHED"
  | "CANCELLED"
  | "DATE_NOT_ANNOUNCED"
  | "SOLD_OUT";

export const LIFECYCLE_LABELS: Record<PublicLifecycle, string> = {
  UPCOMING: "Upcoming",
  HAPPENING_NOW: "Happening now",
  FINISHED: "Finished",
  CANCELLED: "Cancelled",
  DATE_NOT_ANNOUNCED: "Date not announced",
  SOLD_OUT: "Sold out",
};

export type AdmissionKind =
  | "PAID" | "FREE_REGISTRATION" | "FREE_ENTRY" | "DONATION" | "MIXED" | "UNKNOWN";

export const ADMISSION_LABELS: Record<AdmissionKind, string> = {
  PAID: "Paid entry",
  FREE_REGISTRATION: "Free — registration required",
  FREE_ENTRY: "Free entry",
  DONATION: "Donation",
  MIXED: "Mixed admission",
  UNKNOWN: "Admission to be confirmed",
};

/** True when the event belongs to the upcoming-first public feed. */
export function inUpcomingFeed(e: Pick<EventSummary, "lifecycle">): boolean {
  return e.lifecycle === "UPCOMING" || e.lifecycle === "HAPPENING_NOW" || e.lifecycle === "SOLD_OUT";
}

/** True when the event belongs to the FINISHED archive. */
export function inFinishedArchive(e: Pick<EventSummary, "lifecycle">): boolean {
  return e.lifecycle === "FINISHED";
}

export interface VenueMapSection {
  id: string;
  name: string;
  kind: string;
  rows?: number;
  seats_per_row?: number;
  zone: string;
}

export interface VenueMap {
  version: number;
  kind: string;
  sections: VenueMapSection[];
}

export interface EventDetail extends EventSummary {
  zones: { id: string; name: string }[];
  venue_map: VenueMap | null;
  /** v2.7 (floor row 8): tiers carry per-seat rows — the fan picks seats
   * on the interactive map (GET /api/events/:slug/seats for the live
   * statuses). */
  seat_level?: boolean;
  rails: { id: string; label: string; method: string; capture: string }[];
}

/* ---- v2.7 (floor row 8): the live seat map — structured JSON map data ---- */

export interface SeatMapSection {
  name: string;
  tier_id: string;
  tier_name: string;
  price_minor: number;
  per_order_limit: number;
  remaining: number;
  rows: { label: string; seats: { id: string; num: number; status: "FREE" | "HELD" | "SOLD" }[] }[];
}

export interface SeatMapResponse {
  event_id: string;
  slug: string;
  seat_level: true;
  sections: SeatMapSection[];
  summary: { free: number; held: number; sold: number };
}

export interface QuoteLine {
  label: string;
  amount: number;
}

export interface PriceQuote {
  market: string;
  ccy: string;
  qty: number;
  lines: QuoteLine[];
  total: number;
  face: number;
  fan_fee: number;
  payment_line: number;
  vat: number;
  client_fee: number;
  payments_margin: number;
  /** P2-S7 (floor row 54): present when a validated promo code discounted
   * this quote — `face` is the DISCOUNTED face, the promo_discount line
   * carries the saving, list_face_minor the pre-code price. */
  promo?: {
    code: string;
    kind: "PERCENT" | "FIXED_MINOR";
    value: number;
    funded_by: "PROMOTER" | "PLATFORM";
    discount_minor: number;
    list_face_minor: number;
  };
}

export interface OrderView {
  order_id: string;
  correlation_id: string;
  state: "NEW" | "HELD" | "PAYMENT_PENDING" | "PAID_ISSUED" | "EXPIRED" | "REVERSED";
  qty: number;
  total_minor: number | null;
  quote: PriceQuote | null;
  hold: { id: string; expires_at: string; state: string } | null;
  intent: { id: string; rail: string; provider_txn_id: string; state: string; amount_minor: number; ccy: string } | null;
  payment_expires_at: string | null;
  passes: { right_id: string; status: string; holder_label: string; seat_label?: string | null }[];
  /** v2.7 (floor row 8): the order's seats — the picks/claims behind the
   * hold (HELD) and the issued ones behind the rights (SOLD) */
  seats?: { id: string; label: string; status: string }[];
  event: { slug: string; title: string; market: string; currency: string; venue: string; city: string; starts_at: string; cover: string };
  created_at: string;
  updated_at: string;
}

/** Fan-facing waiting-room status (S3, view 28 Smart Queue row): the live
 * lottery rank replaces arrival order; inventory_status tells the fan page
 * whether seats are being released, all held (TTL may return them), or the
 * tier is exhausted (waiting for returns or the sold-out close). */
export interface QueueStatus {
  state: "WAITING" | "ADMITTED" | "CANCELLED";
  entry_number: number; // insertion ordinal (informational)
  position: number | null; // live lottery rank among this event's WAITING fans
  waiting_total: number;
  order_id: string;
  admitted_at: string | null;
  event: { slug: string; title: string };
  inventory_status: "tickets_available" | "all_tickets_held" | "tier_exhausted";
}

/* ---- P2-S7 (floor row 54): promo codes — the public validate + preview ---- */

export interface PromoValidateResponse {
  ok: true;
  promo: {
    code: string;
    kind: "PERCENT" | "FIXED_MINOR";
    value: number;
    funded_by: "PROMOTER" | "PLATFORM";
    discount_minor: number;
    list_face_minor: number;
  };
  quote: PriceQuote;
  formatted: { total: string; discount: string };
}

/* ---- P2-S7 (floor row 23): split-pay group checkout ---- */

export interface GroupShareView {
  share_id: string;
  order_id: string;
  state: "PENDING" | "PAYING" | "CAPTURED" | "RELEASED" | "REFUNDED";
  payer_label: string;
  tickets: number;
  share_index: number;
  shares_total: number;
  shares_captured: number;
  slice: {
    list_face_minor: number;
    face_minor: number;
    fan_fee_minor: number;
    vat_minor: number;
    promo?: { code: string; discount_minor: number; funded_by: string };
  };
  rails: { id: string; label: string; total_minor: number }[];
  event: { slug: string; title: string; venue: string; city: string; starts_at: string; cover: string; currency: string; market: string };
  tier: { id: string; name: string; price_minor: number };
  group_window_expires_at: string | null;
  paid_at: string | null;
  refunded_at: string | null;
}

export interface GroupView {
  order_id: string;
  state: "NEW" | "HELD" | "PAYMENT_PENDING" | "PAID_ISSUED" | "EXPIRED" | "REVERSED";
  kind: "GROUP";
  qty: number;
  promo_code: string | null;
  lead_user_id: string;
  is_lead: boolean;
  window_expires_at: string | null;
  quote: PriceQuote | null;
  captured_shares: number;
  shares_total: number;
  event: { slug: string; title: string; venue: string; city: string; starts_at: string; cover: string; currency: string; market: string };
  tier: { id: string; name: string; price_minor: number };
  shares: {
    share_id: string;
    share_index: number;
    payer_label: string;
    tickets: number;
    state: GroupShareView["state"];
    rail: string | null;
    amount_minor: number | null;
    paid_at: string | null;
    claim_token?: string;
    claim_url?: string;
  }[];
  created_at: string;
  updated_at: string;
}

export interface DisplayPass {
  right_id: string;
  event_id: string;
  tier_id: string;
  holder_label: string;
  /** v2.7 (floor row 8): the pass carries its seat ("Stalls · Row B · Seat 4") */
  seat_label?: string | null;
  code: string;
  window_remaining: number;
  offline_expires_at: string;
  status: string;
  chain_count: number;
}

/* ---- promoter allocations (S3 floor row: holds, allocations & comp blocks) ---- */

export type AllocationKind = "COMP" | "ARTIST" | "PROMO" | "HOLDBACK";

export interface Allocation {
  id: string;
  event_id: string;
  tier_id: string;
  kind: AllocationKind;
  qty: number;
  released: number;
  live: number; // qty - released (seats still blocked)
  note: string;
  created_by: string;
  created_at: string;
}

export interface TierPool {
  tier_id: string;
  name: string;
  capacity: number;
  saleable: number;
  allocated: number;
  sold: number;
  held: number;
  allocated_pct_of_house: number; // e.g. 5.2
}

export interface AllocationEventRef {
  id: string;
  slug: string;
  title: string;
}

export interface AllocationSummary {
  event: AllocationEventRef | null;
  tiers: Array<TierPool | null>;
  house: { capacity: number; allocated: number; allocated_pct: number };
}

export interface AllocationsResponse {
  allocations: Allocation[];
  summaries: AllocationSummary[];
}

export interface CreateAllocationResponse {
  allocation: Pick<Allocation, "id" | "event_id" | "tier_id" | "kind" | "qty" | "live" | "note">;
  tier_pool: TierPool;
}

export interface ReleaseAllocationResponse {
  released: number;
  tier_pool: TierPool;
}

/* ---- S7: live promoter dashboard · door lists + dual-control comps · settlement sheets ---- */

export interface CompRequestView {
  id: string;
  event_id: string;
  tier_id: string;
  allocation_id: string;
  kind: AllocationKind;
  qty: number;
  guests: { name: string; note?: string }[];
  reason: string;
  status: "PENDING" | "ISSUED" | "DENIED" | "CANCELLED";
  requested_by: string;
  requested_by_name: string;
  decided_by: string | null;
  decided_by_name: string | null;
  decided_at: string | null;
  created_at: string;
}

export interface CompPool {
  id: string;
  event_id: string;
  tier_id: string;
  kind: AllocationKind;
  qty: number;
  released: number;
  issued: number;
  live: number; // qty - released - issued
  note: string;
  created_by: string;
  created_at: string;
}

export interface RequestCompsResponse {
  request: CompRequestView;
  pool: CompPool;
}

export interface DecideCompResponse {
  request: CompRequestView;
  issued?: { right_id: string; guest: string }[];
  pool?: CompPool;
}

export type DoorStatus = "EXPECTED" | "CHECKED_IN" | "REVOKED";

export interface DoorEntry {
  entry_id: string;
  right_id: string;
  source: "SALE" | AllocationKind;
  guest_name: string;
  note: string;
  tier_id: string;
  tier_name: string;
  status: DoorStatus;
  scan: { result: string; lane: string; scanned_at: string } | null;
  issued_at: string;
}

export interface DoorListResponse {
  event: { id: string; slug: string; title: string; venue: string; city: string; starts_at: string; currency: string };
  entries: DoorEntry[];
  counts: { total: number; expected: number; checked_in: number; revoked: number; paid: number; comps: number };
  reconciliation: {
    rights_consumed: number;
    admitted_scans: number;
    checked_in_entries: number;
    unmatched_scan_rights: string[];
    tie_out: boolean;
  };
}

export interface SettlementResponse {
  event: { id: string; slug: string; title: string; venue: string; city: string; market: string; currency: string; starts_at: string };
  payments: { captured: number; refunded: number };
  sheet: {
    gross_captured_minor: number;
    refunds_minor: number;
    net_sales_minor: number;
    fan_fees_minor: number;
    client_fees_minor: number;
    payments_margin_minor: number;
    platform_fees_minor: number;
    rail_fees_minor: number;
    vat_minor: number;
    wht_minor: number;
    artist_payable_minor: number;
    venue_payable_minor: number;
    promoter_earned_minor: number;
    payouts_executed_minor: number;
    promoter_payable_minor: number;
    identity_diff_minor: number;
  };
  ledger_check: {
    by_account: { account: string; net_minor: number }[];
    sheet_promoter_payable_minor: number;
    ledger_promoter_payable_minor: number;
    diff_minor: number;
    equals_ledger_to_cent: boolean;
  };
  comps: { count: number; face_value_minor: number; note: string };
  tickets: { sold_qty: number; refunded_qty: number };
  generated_at: string;
}

export interface PromoterPulse {
  event_id: string;
  slug: string;
  title: string;
  currency: string;
  server_time: string;
  sold_qty: number;
  revenue_minor: number;
  attendance: number;
  comps: number;
  remaining: number;
  held: number;
  recent: { at: string; kind: "SALE" | "COMP" | "SCAN" | "REFUND"; label: string; amount_minor?: number }[];
}

/* ---- S8: box-office POS + ESC/POS · T+3 payouts · fraud v1 (the release gate) ---- */

export interface PosShiftView {
  event_id: string;
  lane: string;
  serial_start: number;
  serial_next: number;
  pos_seats: number;
  pool_live: number;
  opened_at: string | null;
  closed_at: string | null;
  tiers: { id: string; name: string; price_minor: number; ccy: string }[];
  tally: { sales: number; qty: number; total_minor: number; ccy: string };
}

export interface PosSaleResponse {
  sale: {
    id: number;
    order_id: string;
    event_id: string;
    lane: string;
    tier_id: string;
    qty: number;
    amount_minor: number;
    ccy: string;
    float_serial: number;
    tender: string;
    tendered_minor: number;
    change_minor: number;
    receipt_code: string;
    sold_at: string;
    source: "ONLINE" | "OFFLINE";
  };
  receipt: { hex: string; sha256: string; len: number; preview: string[] };
  rights: { right_id: string; code: string; window_remaining: number }[];
}

export interface PosReceiptResponse {
  sale_id: number;
  regenerated_sha256: string;
  stored_sha256: string | null;
  byte_identical: boolean;
  len: number;
  hex: string;
  preview: string[];
}

export interface PosCloseoutResponse {
  event_id: string;
  lane: string;
  sales: number;
  cash_total_minor: number;
  ledger_cash_total_minor: number;
  tied: number;
  drift: string[];
  ok: boolean;
  serials: { first: number | null; last: number | null; contiguous: boolean };
  tally: { sales: number; qty: number; total_minor: number; ccy: string };
}

export interface PayoutMatchView {
  amount_minor: number;
  sheet_promoter_payable_minor: number;
  ledger_promoter_payable_minor: number;
  diff_minor: number;
  identity_diff_minor: number;
  gross_captured_minor: number;
  refunds_minor: number;
  net_sales_minor: number;
  equals_ledger_to_cent: boolean;
  prepared_at: string;
}

export interface PayoutView {
  id: string;
  event_id: string;
  event_title?: string;
  payee: string;
  account_ref: string;
  amount_minor: number;
  ccy: string;
  payout_date: string;
  status: "DRAFT" | "APPROVED_A" | "DRY_RUN" | "EXECUTED";
  dry_run: number;
  approver_a: string | null;
  approver_b: string | null;
  match: PayoutMatchView;
  created_at: string;
  approved_at: string | null;
  executed_at: string | null;
  dual_control_ok?: boolean;
}

export interface PayoutMetrics {
  payouts: { by_status: Record<string, number>; total: number; executed: number; dry_runs: number };
  matches: {
    id: string; event_id: string; event_title: string; status: string; dry_run: boolean;
    amount_minor: number; payout_date: string; sheet_payable_minor: number; ledger_payable_minor: number;
    diff_minor: number; three_way_match: boolean; dual_control_ok: boolean;
  }[];
  all_match: boolean;
  single_approver_releases: number;
  executed_total_minor: number;
  dry_run_total_minor: number;
  rules: { settlement: string; dual_control: string };
}

export interface FraudMetrics {
  rules: {
    velocity: { limit: number; window_ms: number };
    blocklist_cooldown_ms: number;
    captcha_max_attempts: number;
    supervised_channel: string;
  };
  events: { by_kind: Record<string, number>; total: number };
  blocklist: { tokens: number; currently_blocked: number };
  captcha: { invalidated_by_abuse: number };
  bot_blocked: {
    blocked_tokens: number;
    paid_orders_from_blocked_tokens: number;
    verdict: string;
  };
  recent: { id: number; kind: string; device_token: string; detail: string; action: string; created_at: string }[];
}

export function fmtMinor(minor: number | null | undefined, ccy?: string): string {
  if (minor === null || minor === undefined) return "—";
  const currency = ccy ?? "USD";
  const symbol = currency === "ZAR" ? "R" : currency === "KES" ? "KSh " : currency === "NGN" ? "₦" : currency === "GHS" ? "GH₵" : "$";
  return `${symbol}${(minor / 100).toFixed(2)}`;
}

/** Retail display variant (theme hardening 2026-11-25): discovery surfaces
 * ("all-in from …" on cards) print whole-currency amounts with thousands
 * separators — "KSh 2,804", never "KSh 2803.55". KES/NGN/GHS quote whole
 * amounts in practice; the round is a ceil so a card never advertises below
 * the true all-in. USD/ZAR keep cents. Ledger-exact totals (checkout, recon)
 * still use fmtMinor. */
export function fmtMinorRetail(minor: number | null | undefined, ccy?: string): string {
  if (minor === null || minor === undefined) return "—";
  const currency = ccy ?? "USD";
  const symbol = currency === "ZAR" ? "R" : currency === "KES" ? "KSh " : currency === "NGN" ? "₦" : currency === "GHS" ? "GH₵" : "$";
  const whole = currency === "KES" || currency === "NGN" || currency === "GHS";
  const amount = whole ? Math.ceil(minor / 100) : minor / 100;
  return `${symbol}${amount.toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  })}`;
}

export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export const LINE_LABELS: Record<string, string> = {
  face: "Ticket price",
  promo_discount: "Promo code discount",
  fan_fee: "Service fee (8% cap)",
  payment_line: "Payment cost (rail + margin)",
  vat: "VAT on fee (per market)",
};

/* ---- P2-S2: the resale marketplace (capped-price, ledger-exact) ---- */

export interface ResaleListing {
  listing_id: string;
  right_id: string;
  state: "LISTED" | "RESERVED" | "SOLD" | "CANCELLED";
  event: { slug: string; title: string; city: string; venue: string; starts_at: string; cover: string; market: MarketCode; currency: string };
  tier: { id: string; name: string; face_minor: number };
  ask_minor: number;
  face_minor: number;
  cap_minor: number;
  discount_pct: number;
  seller_label: string;
  chain_count: number;
  from_price: { total_minor: number; rail: string; ccy: string } | null;
  reserved_until: string | null;
  buyer_order_id: string | null;
  mine: boolean;
  listed_at: string;
}

export interface ResaleMetrics {
  policy: { cap_bps: number; cap_rule: string; resale_fee_bps: number; reserve_ttl_secs: number };
  listings: { listed: number; reserved: number; sold: number; cancelled: number };
  sold_count: number;
  sold_gmv_minor: number;
  platform_resale_fees_minor: number;
  avg_ask_vs_face: number;
  seller_payables_minor: number;
};

/* ================================================================== */
/* R3 discovery fetchers (TH-DISCOVERY-RELEVANCE-MAP-01) — the shared
 * client access to the lifecycle-aware events feed, the FINISHED archive,
 * the series-editions contract and the geographic map payload. */

export interface DiscoveryCounts {
  total_classified: number;
  upcoming: number;
  finished: number;
  needs_completion_review: number;
  cancelled: number;
  date_not_announced: number;
  sold_out: number;
}

export interface EventsFeedResponse {
  events: EventSummary[];
  count: number;
  total: number;
  offset: number;
  limit: number;
  lifecycle: string;
  counts: DiscoveryCounts;
}

export interface FinishedFacet {
  value: string;
  count: number;
}

export interface FinishedDirectoryResponse {
  events: EventSummary[];
  count: number;
  total: number;
  facets: {
    year: FinishedFacet[];
    country: FinishedFacet[];
    city: FinishedFacet[];
    genre: FinishedFacet[];
    organizer: FinishedFacet[];
  };
}

export interface SeriesEditionEntry {
  slug: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  lifecycle: PublicLifecycle;
  city: string | null;
  venue: string | null;
}

export interface SeriesResponse {
  series_external_id: string;
  name: string;
  market_scope: string | null;
  editions: SeriesEditionEntry[];
  previous_editions: SeriesEditionEntry[];
  next_edition: { slug: string; title: string; starts_at: string; lifecycle: PublicLifecycle } | null;
  next_date_status: "ANNOUNCED" | "NOT_ANNOUNCED";
}

export interface MapMarkerClient {
  key: string;
  kind: "VENUE" | "APPROX_CITY";
  latitude: number;
  longitude: number;
  label: string;
  city: string | null;
  country: string | null;
  events: {
    id: string;
    slug: string;
    title: string;
    venue: string | null;
    city: string | null;
    country: string | null;
    starts_at: string | null;
    lifecycle: PublicLifecycle;
    category: string | null;
    organizer: string | null;
    admission_kind: string | null;
    from_price_minor: number | null;
    currency: string | null;
  }[];
}

export interface MapPayloadClient {
  mode: "UPCOMING" | "FINISHED" | "ALL";
  markers: MapMarkerClient[];
  unlocated: { event: MapMarkerClient["events"][number]; reason: string }[];
  list: MapMarkerClient["events"][number][];
  layers: Record<string, number>;
  counts: {
    mode: string;
    listTotal: number;
    pinEvents: number;
    venuePinEvents: number;
    approxCityPinEvents: number;
    unlocated: number;
    markers: number;
    clusters: number;
    parity: { listEqualsPinPlusUnlocated: boolean; pinEqualsVenuePlusApprox: boolean };
  };
}

export async function fetchEventsFeed(params: {
  lifecycle?: "upcoming" | "finished" | "all";
  city?: string;
  category?: string;
  q?: string;
  sort?: "recommended" | "soonest" | "newest";
  limit?: number;
  offset?: number;
} = {}): Promise<EventsFeedResponse> {
  const usp = new URLSearchParams();
  if (params.lifecycle) usp.set("lifecycle", params.lifecycle);
  if (params.city) usp.set("city", params.city);
  if (params.category) usp.set("category", params.category);
  if (params.q) usp.set("q", params.q);
  if (params.sort) usp.set("sort", params.sort);
  if (params.limit) usp.set("limit", String(params.limit));
  if (params.offset) usp.set("offset", String(params.offset));
  const qs = usp.toString();
  return engineFetch<EventsFeedResponse>(`/api/events${qs ? `?${qs}` : ""}`);
}

export async function fetchFinishedDirectory(params: {
  year?: string;
  country?: string;
  city?: string;
  genre?: string;
  organizer?: string;
} = {}): Promise<FinishedDirectoryResponse> {
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) usp.set(k, v);
  const qs = usp.toString();
  return engineFetch<FinishedDirectoryResponse>(`/api/events/finished${qs ? `?${qs}` : ""}`);
}

export async function fetchSeries(externalId: string): Promise<SeriesResponse> {
  return engineFetch<SeriesResponse>(`/api/discovery/series/${encodeURIComponent(externalId)}`);
}

export async function fetchMapPayload(params: {
  mode?: "upcoming" | "finished" | "all";
  city?: string;
  category?: string;
  q?: string;
} = {}): Promise<MapPayloadClient> {
  const usp = new URLSearchParams();
  if (params.mode) usp.set("mode", params.mode);
  if (params.city) usp.set("city", params.city);
  if (params.category) usp.set("category", params.category);
  if (params.q) usp.set("q", params.q);
  const qs = usp.toString();
  return engineFetch<MapPayloadClient>(`/api/discovery/map${qs ? `?${qs}` : ""}`);
}
