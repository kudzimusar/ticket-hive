/**
 * P2-S3/S4/S5 market entries (2026-11-24) — the KE · NG · GH anchor data.
 *
 * One module, two consumers, zero drift: db.ts calls seedMarketEntries() at
 * module load (idempotent INSERT OR IGNORE — the registry pattern from schema
 * v1.9, so the anchors land on the LIVE database without a destructive
 * reseed, preserving the GA-replay demo state and the filed evidence), and
 * seed() spreads MARKET_EVENTS into the catalog so any future explicit
 * reseed reproduces them. The 24 anchor LOIs re-run the G5 40-LOI playbook
 * locally (the runway's "anchor-LOI drives per market").
 *
 * Lighthouses per the Phase 2 runway: Nairobi ×2 → KE decision · Lagos +
 * Abuja → NG decision · Accra → GH decision. Organizers are in-register.
 */

export type MarketCode = "ZW" | "ZA" | "KE" | "NG" | "GH";
export type MarketCcy = "USD" | "ZAR" | "KES" | "NGN" | "GHS";

export interface MarketTier {
  id: string;
  zone: string;
  name: string;
  price: number;
  remaining: number;
}

export interface MarketAnchorEvent {
  id: string;
  slug: string;
  title: string;
  category: string;
  city: string;
  country: MarketCode;
  venue: string;
  starts_at: string;
  organizer: string;
  description: string;
  currency: MarketCcy;
  cover: string;
  artist_share_bps?: number;
  venue_share_bps?: number;
  transfer_enabled?: boolean;
  status?: string;
  venue_map?: { version: number; kind: string; seat_level?: boolean; sections: { id: string; name: string; kind: string; rows?: number; seats_per_row?: number; zone: string }[] };
  zones: { id: string; name: string }[];
  tiers: MarketTier[];
}

/* ---------------- the 5 lighthouse events (supply-first, the G5 pattern) ---------------- */

export const MARKET_EVENTS: MarketAnchorEvent[] = [
  {
    id: "evt_ke_nairobi_tour",
    slug: "african-stars-tour-nairobi",
    title: "African Stars Tour 2027 — Nairobi Stop",
    category: "music",
    city: "Nairobi",
    country: "KE",
    venue: "Kasarani Indoor Arena, Nairobi",
    starts_at: "2027-01-16T18:00:00+03:00",
    organizer: "Nairobi Live Entertainment",
    cover: "/events/art-afrobeats.png",
    description:
      "The continental tour's Nairobi stop — the full production, three supporting acts and the headline set. Gates 16:00, family zones, matatu-friendly parking. Pay with M-Pesa STK push: approve on your phone, pass on your phone.",
    currency: "KES",
    artist_share_bps: 1500,
    zones: [
      { id: "zone_ke_floor", name: "Arena Floor" },
      { id: "zone_ke_grand", name: "Grand Stand" },
    ],
    tiers: [
      { id: "tier_ke_tour_ga", zone: "zone_ke_floor", name: "General Admission", price: 250000, remaining: 3500 },
      { id: "tier_ke_tour_gold", zone: "zone_ke_floor", name: "Golden Circle", price: 600000, remaining: 600 },
      { id: "tier_ke_tour_vip", zone: "zone_ke_grand", name: "VIP Lounge", price: 1200000, remaining: 150 },
    ],
  },
  {
    id: "evt_ke_praise",
    slug: "nairobi-praise-festival",
    title: "Nairobi Praise Festival 2027",
    category: "gospel",
    city: "Nairobi",
    country: "KE",
    venue: "Kenyatta International Convention Centre",
    starts_at: "2027-01-23T17:00:00+03:00",
    organizer: "Nairobi Gospel Collective",
    cover: "/events/art-gospel.png",
    description:
      "A mass worship evening with a 400-voice choir, guest ministers and the KICC amphitheatre acoustics. Family seating, secure parking, food courts from 14:00. All-in pricing from the first tap; M-Pesa accepted.",
    currency: "KES",
    artist_share_bps: 1000,
    zones: [
      { id: "zone_kicc_amphi", name: "Amphitheatre" },
      { id: "zone_kicc_deck", name: "Plenary Deck" },
    ],
    tiers: [
      { id: "tier_ke_praise_ga", zone: "zone_kicc_amphi", name: "General Admission", price: 150000, remaining: 2500 },
      { id: "tier_ke_praise_vip", zone: "zone_kicc_deck", name: "VIP Seating", price: 450000, remaining: 300 },
    ],
  },
  {
    id: "evt_ng_lagos_tour",
    slug: "african-stars-tour-lagos",
    title: "African Stars Tour 2027 — Lagos Stop",
    category: "music",
    city: "Lagos",
    country: "NG",
    venue: "Eko Convention Centre, Victoria Island",
    starts_at: "2027-01-30T19:00:00+01:00",
    organizer: "Lagos Live Entertainment",
    cover: "/events/art-amapiano.png",
    description:
      "The Lagos stop of the continental tour — headline afrobeats, live band, and the Eko hall at full production. Doors 17:00. Pay with Flutterwave or Paystack: cards, bank transfer, USSD — all-in price before you commit.",
    currency: "NGN",
    artist_share_bps: 1500,
    zones: [
      { id: "zone_eko_hall", name: "Main Hall" },
      { id: "zone_eko_lagoon", name: "Lagoon Terrace" },
    ],
    tiers: [
      { id: "tier_ng_tour_ga", zone: "zone_eko_hall", name: "General Admission", price: 800000, remaining: 4000 },
      { id: "tier_ng_tour_table", zone: "zone_eko_lagoon", name: "Lagoon Table (4 pax)", price: 2500000, remaining: 200 },
    ],
  },
  {
    id: "evt_ng_abuja_gospel",
    slug: "abuja-gospel-convention",
    title: "Abuja Gospel Convention 2027",
    category: "gospel",
    city: "Abuja",
    country: "NG",
    venue: "International Conference Centre, Abuja",
    starts_at: "2027-02-06T17:00:00+01:00",
    organizer: "Abuja Gospel Network",
    cover: "/events/art-gospel.png",
    description:
      "The capital's mass convention — choirs from six states, guest psalmists, and the ICC main hall. Family seating and group sales welcome. All-in pricing, rotating-code passes, no queues at the door.",
    currency: "NGN",
    artist_share_bps: 1000,
    zones: [
      { id: "zone_icc_main", name: "Main Hall" },
      { id: "zone_icc_vip", name: "Diplomatic Box" },
    ],
    tiers: [
      { id: "tier_ng_conv_ga", zone: "zone_icc_main", name: "General Admission", price: 500000, remaining: 2000 },
      { id: "tier_ng_conv_vip", zone: "zone_icc_vip", name: "VIP Box", price: 1500000, remaining: 250 },
    ],
  },
  {
    id: "evt_gh_accra_tour",
    slug: "african-stars-tour-accra",
    title: "African Stars Tour 2027 — Accra Stop",
    category: "music",
    city: "Accra",
    country: "GH",
    venue: "Accra International Conference Centre",
    starts_at: "2027-02-13T19:00:00+00:00",
    organizer: "Accra Live Collective",
    cover: "/events/art-afrobeats.png",
    description:
      "The Accra stop — highlife heritage meets the tour's full production, one night at the AICC. Gates 17:00. Pay with MTN MoMo: approve the prompt, your rotating pass is on your phone before the opening act.",
    currency: "GHS",
    artist_share_bps: 1200,
    zones: [
      { id: "zone_aicc_hall", name: "Main Hall" },
      { id: "zone_aicc_terrace", name: "Terrace" },
    ],
    tiers: [
      { id: "tier_gh_tour_ga", zone: "zone_aicc_hall", name: "General Admission", price: 12000, remaining: 2000 },
      { id: "tier_gh_tour_gold", zone: "zone_aicc_terrace", name: "Golden Circle", price: 30000, remaining: 300 },
    ],
  },
];

/* ---------------- the 24 anchor LOIs (the 40-LOI playbook, re-run locally) ----------------
 * KE: Nairobi 6 + Mombasa 2 · NG: Lagos 6 + Abuja 2 · GH: Accra 6 + Kumasi 2.
 * [id, org, contact, city, market, segment, signed_at, target_events, user_id] */
export const MARKET_LOIS: [string, string, string, string, MarketCode, string, string, number, string][] = [
  ["loi_41", "Nairobi Live Entertainment", "W. Kamau", "Nairobi", "KE", "music", "2026-11-23", 7, "u_loi_41"],
  ["loi_42", "Nairobi Gospel Collective", "Pastor G. Wanjiru", "Nairobi", "KE", "faith", "2026-11-23", 5, "u_loi_42"],
  ["loi_43", "Kasarani Arena Programming", "D. Ochieng", "Nairobi", "KE", "venue", "2026-11-23", 8, "u_loi_43"],
  ["loi_44", "Nairobi Amapiano Collective", "B. Achieng", "Nairobi", "KE", "music", "2026-11-23", 6, "u_loi_44"],
  ["loi_45", "Nairobi Comedy Circuit", "K. Njoroge", "Nairobi", "KE", "comedy", "2026-11-23", 5, "u_loi_45"],
  ["loi_46", "Rift Valley Arts Trust", "E. Cheruiyot", "Nairobi", "KE", "festival", "2026-11-23", 3, "u_loi_46"],
  ["loi_47", "Mombasa Cultural Promotions", "A. Salim", "Mombasa", "KE", "festival", "2026-11-23", 4, "u_loi_47"],
  ["loi_48", "Coast Live House", "F. Hamisi", "Mombasa", "KE", "venue", "2026-11-23", 5, "u_loi_48"],
  ["loi_49", "Lagos Live Entertainment", "C. Adeyemi", "Lagos", "NG", "music", "2026-11-23", 8, "u_loi_49"],
  ["loi_50", "Lagos Gospel Network", "Rev. O. Adebayo", "Lagos", "NG", "faith", "2026-11-23", 5, "u_loi_50"],
  ["loi_51", "Eko Hall Programming", "T. Balogun", "Lagos", "NG", "venue", "2026-11-23", 9, "u_loi_51"],
  ["loi_52", "Yaba Afrobeats Collective", "S. Ogunleye", "Lagos", "NG", "music", "2026-11-23", 7, "u_loi_52"],
  ["loi_53", "Lagos Comedy Union", "P. Eze", "Lagos", "NG", "comedy", "2026-11-23", 6, "u_loi_53"],
  ["loi_54", "Victoria Island Live", "N. Okonkwo", "Lagos", "NG", "venue", "2026-11-23", 6, "u_loi_54"],
  ["loi_55", "Abuja Gospel Network", "Deacon J. Musa", "Abuja", "NG", "faith", "2026-11-23", 5, "u_loi_55"],
  ["loi_56", "Abuja Conference Programming", "L. Bello", "Abuja", "NG", "venue", "2026-11-23", 7, "u_loi_56"],
  ["loi_57", "Accra Live Collective", "K. Mensah", "Accra", "GH", "music", "2026-11-23", 7, "u_loi_57"],
  ["loi_58", "Accra Gospel Assembly", "Rev. D. Boateng", "Accra", "GH", "faith", "2026-11-23", 5, "u_loi_58"],
  ["loi_59", "AICC Programming Partners", "Y. Asante", "Accra", "GH", "venue", "2026-11-23", 8, "u_loi_59"],
  ["loi_60", "Osu Live House", "E. Quaye", "Accra", "GH", "venue", "2026-11-23", 5, "u_loi_60"],
  ["loi_61", "Accra Highlife Society", "A. Darko", "Accra", "GH", "music", "2026-11-23", 6, "u_loi_61"],
  ["loi_62", "Accra Comedy Basement", "R. Tetteh", "Accra", "GH", "comedy", "2026-11-23", 4, "u_loi_62"],
  ["loi_63", "Kumasi Cultural Centre Events", "O. Prempeh", "Kumasi", "GH", "festival", "2026-11-23", 4, "u_loi_63"],
  ["loi_64", "Ashanti Live Promotions", "V. Owusu", "Kumasi", "GH", "music", "2026-11-23", 5, "u_loi_64"],
];

/** Idempotent anchor landing on a LIVE database (INSERT OR IGNORE everywhere):
 * events + zones + tiers, the four new rails' state rows, the 24 LOI register
 * rows and their promoter users. Called at db.ts module load, after the
 * schema v2.1 migrations — safe on every hot reload. */
export function seedMarketEntries(run: (sql: string, params?: unknown[]) => unknown, esc: (ident: string) => string) {
  for (const e of MARKET_EVENTS) {
    run(
      `INSERT OR IGNORE INTO events (id, slug, title, category, city, country, market, venue, starts_at,
          organizer, cover, description, currency, transfer_enabled, artist_share_bps, venue_share_bps, status, venue_map_json)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        e.id, e.slug, e.title, e.category, e.city, e.country, e.country, e.venue, e.starts_at,
        e.organizer, e.cover, e.description, e.currency,
        e.transfer_enabled === false ? 0 : 1, e.artist_share_bps ?? 0, e.venue_share_bps ?? 0, "ON_SALE",
        JSON.stringify({
          version: 1,
          kind: "ga",
          sections: e.zones.map((z, i) => ({ id: `s${i + 1}`, name: z.name, kind: "ga", zone: z.name })),
        }),
      ],
    );
    for (const z of e.zones) {
      run("INSERT OR IGNORE INTO zones (id, event_id, name) VALUES (?,?,?)", [z.id, e.id, z.name]);
    }
    for (const t of e.tiers) {
      run(
        "INSERT OR IGNORE INTO tiers (id, event_id, zone_id, name, price_minor, remaining, capacity, per_order_limit) VALUES (?,?,?,?,?,?,?,4)",
        [t.id, e.id, t.zone, t.name, t.price, t.remaining, t.remaining],
      );
    }
  }
  for (const rail of ["mpesa", "flutterwave", "paystack_ng", "momo"]) {
    run(`INSERT OR IGNORE INTO rails_state (rail) VALUES (${esc(rail)})`);
  }
  for (const [id, org, contact, city, market, segment, signedAt, target, userId] of MARKET_LOIS) {
    const seq = Number(id.slice(4));
    run(
      `INSERT OR IGNORE INTO users (id, email, name, role, token) VALUES (?,?,?,?,?)`,
      [userId, `loi${seq}@promoters.tickethive.africa`, `${org} (${contact})`, "promoter", `demo-loi-${seq}`],
    );
    run(
      `INSERT OR IGNORE INTO loi_promoters (id, org, contact, city, market, segment, signed_at, loi_ref, target_events, promoter_user_id, status)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [id, org, contact, city, market, segment, signedAt, `LOI-2026-${market}-${String(seq).padStart(3, "0")}`, target, userId, "ONBOARDED"],
    );
  }
}
