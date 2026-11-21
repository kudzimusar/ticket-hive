/**
 * TicketHive engine-core — seed data.
 *
 * Eight anchor events across the Wave 1 co-anchors (Rule R1): Zimbabwe
 * (Harare/Bulawayo — live music, comedy, gospel, festivals) and South
 * Africa (Joburg/Cape Town). TrailBase schema v1.
 */
import { db, now } from "./db";

type SeedTier = { id: string; zone: string; name: string; price: number; remaining: number };
type SeedEvent = {
  id: string;
  slug: string;
  title: string;
  category: string;
  city: string;
  country: "ZW" | "ZA";
  venue: string;
  starts_at: string;
  organizer: string;
  description: string;
  currency: "USD" | "ZAR";
  artist_share_bps?: number;
  venue_share_bps?: number;
  transfer_enabled?: boolean;
  zones: { id: string; name: string }[];
  tiers: SeedTier[];
};

const EVENTS: SeedEvent[] = [
  {
    id: "evt_hre_praise",
    slug: "harare-praise-night",
    title: "Harare Praise Night",
    category: "gospel",
    city: "Harare",
    country: "ZW",
    venue: "Heartbeat Arena, Borrowdale",
    starts_at: "2027-02-20T18:00:00+02:00",
    organizer: "UFIC Music Ministry",
    description:
      "A night of mass worship with a 300-voice choir, guest psalmists and the Harare Praise Orchestra. Family seating, secure parking, food courts from 15:00.",
    currency: "USD",
    artist_share_bps: 1000,
    zones: [
      { id: "zone_floor", name: "Floor" },
      { id: "zone_grand", name: "Grand Stand" },
    ],
    tiers: [
      { id: "tier_praise_ga", zone: "zone_floor", name: "General Admission", price: 1000, remaining: 1200 },
      { id: "tier_praise_gold", zone: "zone_floor", name: "Golden Circle", price: 2500, remaining: 400 },
      { id: "tier_praise_vip", zone: "zone_grand", name: "VIP Lounge", price: 6000, remaining: 120 },
    ],
  },
  {
    id: "evt_byo_comedy",
    slug: "bulawayo-comedy-sessions",
    title: "Bulawayo Comedy Sessions",
    category: "comedy",
    city: "Bulawayo",
    country: "ZW",
    venue: "Nesbitt Castle Theatre",
    starts_at: "2027-02-26T19:30:00+02:00",
    organizer: "Kwela Comedy Collective",
    description:
      "The city's sharpest stand-up lineup in an intimate castle courtyard. Two hours, one mic, zero mercy. Strictly 16+.",
    currency: "USD",
    zones: [
      { id: "zone_hall", name: "Main Hall" },
    ],
    tiers: [
      { id: "tier_comedy_std", zone: "zone_hall", name: "Standard", price: 800, remaining: 300 },
      { id: "tier_comedy_front", zone: "zone_hall", name: "Front Row", price: 1500, remaining: 60 },
    ],
  },
  {
    id: "evt_hre_jacaranda",
    slug: "jacaranda-music-festival",
    title: "Jacaranda Music Festival",
    category: "festival",
    city: "Harare",
    country: "ZW",
    venue: "Alexandra Park",
    starts_at: "2027-03-06T14:00:00+02:00",
    organizer: "Jacaranda Arts Trust",
    description:
      "Twelve acts across two stages under the purple canopy — afro-jazz, sungura, electro and the closing headline set. Gates 14:00, curfew 23:00.",
    currency: "USD",
    artist_share_bps: 1500,
    venue_share_bps: 500,
    zones: [
      { id: "zone_park", name: "Park Grounds" },
      { id: "zone_lakeside", name: "Lakeside VIP" },
    ],
    tiers: [
      { id: "tier_jac_ga", zone: "zone_park", name: "GA — Early Bird", price: 1500, remaining: 2000 },
      { id: "tier_jac_vip", zone: "zone_lakeside", name: "Lakeside VIP (incl. meal)", price: 8000, remaining: 150 },
    ],
  },
  {
    id: "evt_hre_afrobeat",
    slug: "harare-afrobeat-nights",
    title: "Harare Afrobeat Nights",
    category: "music",
    city: "Harare",
    country: "ZW",
    venue: "Representer Live House, Avondale",
    starts_at: "2027-03-13T20:00:00+02:00",
    organizer: "Gonarezhou Sound",
    description:
      "A ten-piece afrobeat orchestra with a full horn section — plus the city's best DJs between sets. Standing show.",
    currency: "USD",
    artist_share_bps: 1200,
    zones: [{ id: "zone_standing", name: "Standing Floor" }],
    tiers: [
      { id: "tier_afro_std", zone: "zone_standing", name: "Standing", price: 1200, remaining: 450 },
    ],
  },
  {
    id: "evt_jhb_amapiano",
    slug: "amapiano-heights-joburg",
    title: "Amapiano Heights — Joburg",
    category: "music",
    city: "Johannesburg",
    country: "ZA",
    venue: "The Heights Rooftop, Braamfontein",
    starts_at: "2027-02-27T17:00:00+02:00",
    organizer: "Heights Live (Pty) Ltd",
    description:
      "Six headline DJs, one rooftop, sunset-to-sunrise amapiano. Logujump dress code optional, good vibes mandatory.",
    currency: "ZAR",
    artist_share_bps: 1500,
    zones: [
      { id: "zone_roof", name: "Rooftop" },
      { id: "zone_deck", name: "Sky Deck" },
    ],
    tiers: [
      { id: "tier_piano_ga", zone: "zone_roof", name: "GA", price: 35000, remaining: 900 },
      { id: "tier_piano_deck", zone: "zone_deck", name: "Sky Deck Table (4 pax)", price: 220000, remaining: 40 },
    ],
  },
  {
    id: "evt_cpt_jazz",
    slug: "cape-town-jazz-collective",
    title: "Cape Town Jazz Collective",
    category: "music",
    city: "Cape Town",
    country: "ZA",
    venue: "The Crypt, Long Street",
    starts_at: "2027-03-05T20:30:00+02:00",
    organizer: "Crypt Jazz Club",
    description:
      "An intimate two-set evening with the Collective's nine-piece house band and a guest saxophonist. Dinner service from 18:30.",
    currency: "ZAR",
    artist_share_bps: 2000,
    zones: [
      { id: "zone_club", name: "Club Floor" },
      { id: "zone_balcony", name: "Balcony" },
    ],
    tiers: [
      { id: "tier_jazz_std", zone: "zone_club", name: "Standard", price: 28000, remaining: 220 },
      { id: "tier_jazz_balcony", zone: "zone_balcony", name: "Balcony + Set Menu", price: 65000, remaining: 80 },
    ],
  },
  {
    id: "evt_cpt_daisies",
    slug: "daisies-countdown-festival",
    title: "Daisies Countdown Festival",
    category: "festival",
    city: "Cape Town",
    country: "ZA",
    venue: "Riverlands Nature Reserve",
    starts_at: "2027-04-03T12:00:00+02:00",
    organizer: "Cape Festive (Pty) Ltd",
    description:
      "The countdown season opener: three stages, 40 acts, artisan market, family lawn and golden-hour headline sets beneath the mountains.",
    currency: "ZAR",
    artist_share_bps: 1200,
    venue_share_bps: 800,
    transfer_enabled: false,
    zones: [
      { id: "zone_field", name: "Main Field" },
      { id: "zone_garden", name: "Garden Lounge" },
    ],
    tiers: [
      { id: "tier_daisies_ga", zone: "zone_field", name: "GA", price: 45000, remaining: 3000 },
      { id: "tier_daisies_garden", zone: "zone_garden", name: "Garden Lounge", price: 120000, remaining: 250 },
    ],
  },
  {
    id: "evt_jhb_soweto",
    slug: "soweto-comedy-nights",
    title: "Soweto Comedy Nights",
    category: "comedy",
    city: "Johannesburg",
    country: "ZA",
    venue: "Soweto Theatre, Jabulani",
    starts_at: "2027-03-19T19:00:00+02:00",
    organizer: "Kasi Laughs",
    description:
      "The township's loudest laugh riot — five comics, one host, a live band warm-up. Doors 18:00, first joke 19:00 sharp.",
    currency: "ZAR",
    zones: [
      { id: "zone_theatre", name: "Theatre" },
    ],
    tiers: [
      { id: "tier_soweto_std", zone: "zone_theatre", name: "Standard", price: 18000, remaining: 400 },
      { id: "tier_soweto_vip", zone: "zone_theatre", name: "VIP Meet & Greet", price: 48000, remaining: 100 },
    ],
  },
];

export function seed() {
  const tx = db.transaction(() => {
    for (const table of [
      "scan_keys", "scans", "revocations", "admission_rights", "ledger_postings", "ledger_events",
      "webhook_receipts", "intents", "holds", "orders", "queue_tickets", "captcha",
      "tiers", "zones", "events", "users", "psp_report", "bank_statement", "rails_state",
      // field-kit demo state (references events — belongs to the reset);
      // drill_runs is deliberately NOT here: it is the immutable evidence vault
      "pos_sales", "cash_floats", "field_exceptions", "field_batches", "field_devices",
    ]) {
      db.run(`DELETE FROM ${table}`);
    }

    const users = [
      ["u_fan", "fan@tickethive.africa", "Tariro (Fan)", "fan", "demo-fan"],
      ["u_promoter", "promoter@tickethive.africa", "Kudzai (Promoter)", "promoter", "demo-promoter"],
      ["u_staff", "staff@tickethive.africa", "Sipho (Gate Staff)", "staff", "demo-staff"],
      ["u_admin", "admin@tickethive.africa", "Thandi (Admin)", "admin", "demo-admin"],
      ["u_drill", "drill@tickethive.africa", "Naledi (Ops Drill Runner)", "admin", "demo-drill"],
    ];
    for (const u of users) {
      db.run("INSERT INTO users (id, email, name, role, token) VALUES (?,?,?,?,?)", u);
    }

    for (const e of EVENTS) {
      db.run(
        `INSERT INTO events (id, slug, title, category, city, country, market, venue, starts_at,
          organizer, cover, description, currency, transfer_enabled, artist_share_bps, venue_share_bps, status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          e.id, e.slug, e.title, e.category, e.city, e.country, e.country, e.venue, e.starts_at,
          e.organizer, `/events/${e.slug}.svg`, e.description, e.currency,
          e.transfer_enabled === false ? 0 : 1, e.artist_share_bps ?? 0, e.venue_share_bps ?? 0, "ON_SALE",
        ],
      );
      for (const z of e.zones) {
        db.run("INSERT INTO zones (id, event_id, name) VALUES (?,?,?)", [z.id, e.id, z.name]);
      }
      for (const t of e.tiers) {
        db.run(
          "INSERT INTO tiers (id, event_id, zone_id, name, price_minor, remaining, per_order_limit) VALUES (?,?,?,?,?,?,4)",
          [t.id, e.id, t.zone, t.name, t.price, t.remaining],
        );
      }
    }

    for (const rail of ["paynow", "paystack", "stripe", "paypal", "ozow"]) {
      db.run("INSERT INTO rails_state (rail) VALUES (?)", [rail]);
    }
  });
  tx();
  console.log(`[seed] ${EVENTS.length} events · 4 RBAC users · schema v1 ready at ${now()}`);
}

/** Boot path: destructive seed ONLY when the database is empty. `bun --hot`
 * re-runs module load on every code edit — an unconditional seed() there
 * wiped live sessions mid-flight (found 2026-11-21 during field-kit browser
 * verification). Explicit resets go through POST /api/admin/reseed. */
export function seedIfEmpty() {
  const row = db.query("SELECT COUNT(*) AS c FROM events").get() as { c: number };
  if (row.c > 0) {
    console.log(`[seed] ${row.c} events already present — boot seed skipped (hot reload preserves state)`);
    return;
  }
  seed();
}
