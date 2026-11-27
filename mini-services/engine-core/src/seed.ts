/**
 * TicketHive engine-core — seed data.
 *
 * Sixteen curated anchor events across the Wave 1 co-anchors (Rule R1) — the
 * eight S2-era anchors plus the eight GA lighthouses (1 international tour
 * stop + 1 church convention per city: Harare, Bulawayo, Joburg, Cape Town) —
 * plus a deterministic generated catalog to the S2 scale target ("100 seeded
 * events (est.) render SSR" — Phase 1 plan view 5). Zimbabwe (Harare/Bulawayo
 * — live music, comedy, gospel, festivals) and South Africa (Joburg/Cape Town
 * and beyond). TrailBase schema v1 + v1.1 venue-map JSON.
 */
import { db, now } from "./db";
import { MARKET_EVENTS, type MarketAnchorEvent } from "./market-entries";
import { seedSeatsForEvent } from "./seats";

type SeedTier = { id: string; zone: string; name: string; price: number; remaining: number };
type SeedEvent = {
  id: string;
  slug: string;
  title: string;
  category: string;
  city: string;
  country: MarketAnchorEvent["country"];
  venue: string;
  starts_at: string;
  organizer: string;
  description: string;
  currency: MarketAnchorEvent["currency"];
  cover?: string;
  artist_share_bps?: number;
  venue_share_bps?: number;
  transfer_enabled?: boolean;
  status?: string;
  venue_map?: { version: number; kind: string; seat_level?: boolean; sections: { id: string; name: string; kind: string; rows?: number; seats_per_row?: number; zone: string }[] };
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
    cover: "/events/art-gospel.png",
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
    cover: "/events/art-comedy.png",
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
    cover: "/events/art-festival.png",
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
    cover: "/events/art-afrobeats.png",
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
    cover: "/events/art-amapiano.png",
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
    cover: "/events/art-jazz.png",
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
    cover: "/events/art-hero-onsale.png",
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
    cover: "/events/art-comedy.png",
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
  /* ---- The 8 lighthouse events (Phase 1 plan: 1 international tour stop +
   * 1 church convention per city — Harare, Bulawayo, Joburg, Cape Town).
   * Organizers are anchor-LOI promoters from the G5 register (loi_promoters);
   * production show dates land in the Dec 2026 – Jan 2027 GA window. ---- */
  {
    id: "evt_lh_hre_tour",
    slug: "african-stars-tour-harare",
    title: "African Stars Tour 2027 — Harare Stop",
    category: "music",
    city: "Harare",
    country: "ZW",
    venue: "National Sports Stadium, Mount Hampden",
    starts_at: "2026-12-05T18:00:00+02:00",
    organizer: "Mbare Music Group",
    cover: "/events/art-afrobeats.png",
    description:
      "The continental tour's Harare stop: three headline acts, a full sungura orchestra and a fireworks finale. Gates 15:00 — the field, the stands, one night.",
    currency: "USD",
    artist_share_bps: 1500,
    venue_share_bps: 500,
    zones: [
      { id: "zone_lh_hre_field", name: "Field" },
      { id: "zone_lh_hre_stands", name: "Stands" },
    ],
    tiers: [
      { id: "tier_lh_hre_gc", zone: "zone_lh_hre_field", name: "Golden Circle", price: 6500, remaining: 450 },
      { id: "tier_lh_hre_ga", zone: "zone_lh_hre_field", name: "GA — Field", price: 2000, remaining: 4000 },
      { id: "tier_lh_hre_east", zone: "zone_lh_hre_stands", name: "East Stand", price: 1200, remaining: 2500 },
    ],
  },
  {
    id: "evt_lh_hre_conv",
    slug: "harare-gospel-convention",
    title: "Harare Gospel Convention 2027",
    category: "gospel",
    city: "Harare",
    country: "ZW",
    venue: "City Sports Centre, Belvedere",
    starts_at: "2026-12-06T14:00:00+02:00",
    organizer: "Zaoga Forward in Faith Events",
    cover: "/events/art-gospel.png",
    description:
      "A two-session city convention: mass choir, guest psalmists and the afternoon youth programme. Family pricing by design; U-12s free with an adult delegate pass.",
    currency: "USD",
    artist_share_bps: 0,
    venue_share_bps: 300,
    zones: [
      { id: "zone_lh_hrec_hall", name: "Main Hall" },
      { id: "zone_lh_hrec_vip", name: "Platform Rows" },
    ],
    tiers: [
      { id: "tier_lh_hrec_del", zone: "zone_lh_hrec_hall", name: "Delegate Pass", price: 800, remaining: 3000 },
      { id: "tier_lh_hrec_fam", zone: "zone_lh_hrec_hall", name: "Family Pass (4)", price: 1500, remaining: 2000 },
      { id: "tier_lh_hrec_vip", zone: "zone_lh_hrec_vip", name: "Platform Row", price: 3500, remaining: 400 },
    ],
  },
  {
    id: "evt_lh_byo_tour",
    slug: "african-stars-tour-bulawayo",
    title: "African Stars Tour 2027 — Bulawayo Stop",
    category: "music",
    city: "Bulawayo",
    country: "ZW",
    venue: "Queens Sports Club, Belmont",
    starts_at: "2026-12-12T18:00:00+02:00",
    organizer: "Mbare Music Group",
    cover: "/events/art-sungura.png",
    description:
      "The tour's Matobo stop under the open sky: headline sungura, a tribute set and the city's own brass opening. Grandstand seating and pitch GA.",
    currency: "USD",
    artist_share_bps: 1500,
    venue_share_bps: 500,
    zones: [
      { id: "zone_lh_byo_pitch", name: "Pitch" },
      { id: "zone_lh_byo_stand", name: "Grandstand" },
    ],
    tiers: [
      { id: "tier_lh_byo_gc", zone: "zone_lh_byo_pitch", name: "Golden Circle", price: 5000, remaining: 300 },
      { id: "tier_lh_byo_ga", zone: "zone_lh_byo_pitch", name: "GA — Pitch", price: 1500, remaining: 3000 },
      { id: "tier_lh_byo_gs", zone: "zone_lh_byo_stand", name: "Grandstand", price: 2500, remaining: 1200 },
    ],
  },
  {
    id: "evt_lh_byo_conv",
    slug: "bulawayo-praise-convention",
    title: "Bulawayo Praise & Worship Convention",
    category: "gospel",
    city: "Bulawayo",
    country: "ZW",
    venue: "Zimbabwe International Trade Fair Hall 4",
    starts_at: "2026-12-13T13:00:00+02:00",
    organizer: "Bulawayo Christian Centre",
    cover: "/events/art-gospel.png",
    description:
      "The city's gathering of choirs: forty congregations, one afternoon of praise, closing with the mass ensemble. Delegate and family pricing.",
    currency: "USD",
    artist_share_bps: 0,
    venue_share_bps: 300,
    zones: [{ id: "zone_lh_byoc_hall", name: "Convention Hall" }],
    tiers: [
      { id: "tier_lh_byoc_del", zone: "zone_lh_byoc_hall", name: "Delegate Pass", price: 700, remaining: 2800 },
      { id: "tier_lh_byoc_fam", zone: "zone_lh_byoc_hall", name: "Family Pass (4)", price: 1200, remaining: 1600 },
      { id: "tier_lh_byoc_vip", zone: "zone_lh_byoc_hall", name: "Choir Circle", price: 2800, remaining: 300 },
    ],
  },
  {
    id: "evt_lh_jhb_tour",
    slug: "african-stars-tour-joburg",
    title: "African Stars Tour 2027 — Joburg Stop",
    category: "music",
    city: "Johannesburg",
    country: "ZA",
    venue: "FNB Stadium, Soweto",
    starts_at: "2026-12-19T17:00:00+02:00",
    organizer: "Soweto Live Entertainment",
    cover: "/events/art-amapiano.png",
    description:
      "The tour's biggest night: 31,000 seats at Soccer City, amapiano headliners, the calabash lit. All-in ZAR pricing; Paystack cards, Ozow EFT and SnapScan at checkout.",
    currency: "ZAR",
    artist_share_bps: 1800,
    venue_share_bps: 600,
    zones: [
      { id: "zone_lh_jhb_field", name: "Field Level" },
      { id: "zone_lh_jhb_mid", name: "Mid Tier" },
    ],
    tiers: [
      { id: "tier_lh_jhb_gc", zone: "zone_lh_jhb_field", name: "Golden Circle", price: 95000, remaining: 5000 },
      { id: "tier_lh_jhb_ga", zone: "zone_lh_jhb_mid", name: "GA", price: 45000, remaining: 25000 },
      { id: "tier_lh_jhb_hosp", zone: "zone_lh_jhb_mid", name: "Hospitality", price: 250000, remaining: 1000 },
    ],
  },
  {
    id: "evt_lh_jhb_conv",
    slug: "joburg-gospel-convention",
    title: "Joburg Gospel Convention 2027",
    category: "gospel",
    city: "Johannesburg",
    country: "ZA",
    venue: "Johannesburg Expo Centre, Nasrec",
    starts_at: "2026-12-20T13:00:00+02:00",
    organizer: "Grace Bible Church Events",
    cover: "/events/art-gospel.png",
    description:
      "Gauteng's mass choir convention: 9,800 delegates, massed voices, POPIA-clean digital passes and VAT-invoice-ready checkout by design.",
    currency: "ZAR",
    artist_share_bps: 0,
    venue_share_bps: 300,
    zones: [
      { id: "zone_lh_jhbc_hall", name: "Main Hall" },
      { id: "zone_lh_jhbc_lounge", name: "Delegate Lounge" },
    ],
    tiers: [
      { id: "tier_lh_jhbc_del", zone: "zone_lh_jhbc_hall", name: "Delegate Pass", price: 35000, remaining: 6000 },
      { id: "tier_lh_jhbc_grp", zone: "zone_lh_jhbc_hall", name: "Group Pass (10)", price: 300000, remaining: 3000 },
      { id: "tier_lh_jhbc_vip", zone: "zone_lh_jhbc_lounge", name: "Delegate Lounge", price: 120000, remaining: 800 },
    ],
  },
  {
    id: "evt_lh_cpt_tour",
    slug: "african-stars-tour-cape-town",
    title: "African Stars Tour 2027 — Cape Town Stop",
    category: "music",
    city: "Cape Town",
    country: "ZA",
    venue: "Cape Town Stadium, Green Point",
    starts_at: "2027-01-09T17:00:00+02:00",
    organizer: "Atlantic Live Co.",
    cover: "/events/art-reggae.png",
    description:
      "The tour closes beneath Table Mountain: 19,300 under the stadium lights, the sunset set first, the headline finale after dark.",
    currency: "ZAR",
    artist_share_bps: 1800,
    venue_share_bps: 600,
    zones: [
      { id: "zone_lh_cpt_field", name: "Field Level" },
      { id: "zone_lh_cpt_up", name: "Upper Tier" },
    ],
    tiers: [
      { id: "tier_lh_cpt_gc", zone: "zone_lh_cpt_field", name: "Golden Circle", price: 85000, remaining: 3500 },
      { id: "tier_lh_cpt_ga", zone: "zone_lh_cpt_up", name: "GA", price: 39000, remaining: 15000 },
      { id: "tier_lh_cpt_vip", zone: "zone_lh_cpt_up", name: "VIP Lounge", price: 195000, remaining: 800 },
    ],
  },
  {
    id: "evt_lh_cpt_conv",
    slug: "cape-town-praise-festival",
    title: "Cape Town Praise Festival",
    category: "gospel",
    city: "Cape Town",
    country: "ZA",
    venue: "Bellville Velodrome",
    starts_at: "2027-01-10T14:00:00+02:00",
    organizer: "Cape Gospel Network",
    cover: "/events/art-gospel.png",
    description:
      "The Wave 1 circle closes where the choir tradition lives: 6,600 voices under the Velodrome roof, afternoon youth session, evening mass ensemble.",
    currency: "ZAR",
    artist_share_bps: 0,
    venue_share_bps: 300,
    zones: [{ id: "zone_lh_cptc_hall", name: "Arena Floor" }],
    tiers: [
      { id: "tier_lh_cptc_std", zone: "zone_lh_cptc_hall", name: "Delegate Pass", price: 30000, remaining: 4000 },
      { id: "tier_lh_cptc_grp", zone: "zone_lh_cptc_hall", name: "Group Pass (10)", price: 250000, remaining: 2000 },
      { id: "tier_lh_cptc_vip", zone: "zone_lh_cptc_hall", name: "Choir Circle", price: 95000, remaining: 600 },
    ],
  },
  {
    // v2.7 (floor row 8): the seat-level demo house — the structured JSON map
    // derives REAL seat rows (72 + 112 + 72 = 256); the map IS the inventory.
    // Fans pick seats on the interactive map; every channel that can't pick
    // (conversational, group, corporate, POS) rides the same best-available
    // claim; passes carry their seat labels.
    id: "evt_hre_jazz",
    slug: "harare-jazz-lounge",
    title: "Harare Jazz & Soul Lounge",
    category: "arts",
    city: "Harare",
    country: "ZW",
    venue: "Reprieve Theatre, Avondale",
    starts_at: "2027-03-06T19:00:00+02:00",
    organizer: "Baobab Events",
    cover: "/events/art-jazz.png",
    description:
      "An intimate seated evening: the Golden Circle tables at the stage lip, the Stalls wrap, the balcony over the room — three sets, one bar, every seat picked by you on the map. All-in pricing from the first tap.",
    currency: "USD",
    artist_share_bps: 800,
    venue_share_bps: 500,
    venue_map: {
      version: 1,
      kind: "seated",
      seat_level: true,
      sections: [
        { id: "s1", name: "Golden Circle", kind: "seated", rows: 6, seats_per_row: 12, zone: "zone_jazz_gc" },
        { id: "s2", name: "Stalls", kind: "seated", rows: 8, seats_per_row: 14, zone: "zone_jazz_st" },
        { id: "s3", name: "Balcony", kind: "seated", rows: 6, seats_per_row: 12, zone: "zone_jazz_bl" },
      ],
    },
    zones: [
      { id: "zone_jazz_gc", name: "Golden Circle" },
      { id: "zone_jazz_st", name: "Stalls" },
      { id: "zone_jazz_bl", name: "Balcony" },
    ],
    tiers: [
      { id: "tier_jazz_gc", zone: "zone_jazz_gc", name: "Golden Circle Table", price: 4500, remaining: 72 },
      { id: "tier_jazz_st", zone: "zone_jazz_st", name: "Stalls", price: 3000, remaining: 112 },
      { id: "tier_jazz_bl", zone: "zone_jazz_bl", name: "Balcony", price: 1800, remaining: 72 },
    ],
  },
];

/* ---- deterministic catalog generation to the S2 scale target -------------
 * 100 total events (8 curated + 92 generated). A seeded PRNG keeps reseed()
 * idempotent: same slugs, same inventory, same dates on every run. */

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GEN = (() => {
  const rnd = mulberry32(20270301); // S1 opens Mar 1, 2027
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];
  const between = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));

  const CITIES: { city: string; country: "ZW" | "ZA"; venues: string[] }[] = [
    { city: "Harare", country: "ZW", venues: ["Harare International Conference Centre", "Reprieve Theatre", "Alex Sports Club", "Belgravia Sports Club", "Avondale Amphitheatre"] },
    { city: "Bulawayo", country: "ZW", venues: ["Bulawayo City Hall", "Large City Hall", "Centenary Park", "Familiar Stage"] },
    { city: "Mutare", country: "ZW", venues: ["Mutare Civic Centre", "Sakubva Community Hall"] },
    { city: "Gweru", country: "ZW", venues: ["Gweru Theatre", "Mkoba Stadium Grounds"] },
    { city: "Johannesburg", country: "ZA", venues: ["The Barnyard Parktown", "Zone 6 Venue, Soweto", "Marks Park Sports Club", "Apollo Theatre Auckland Park"] },
    { city: "Cape Town", country: "ZA", venues: ["Kirstenbosch Amphitheatre", "The Baxter Theatre", "GrandWest Grand Arena", "Good Hope Centre"] },
    { city: "Durban", country: "ZA", venues: ["Durban Botanic Gardens", "uShaka Marine Amphitheatre", "The Playhouse"] },
    { city: "Pretoria", country: "ZA", venues: ["Voortrekker Monument Grounds", "Atterbury Theatre"] },
    { city: "Soweto", country: "ZA", venues: ["Soweto Theatre", "Maponya Mall Piazza"] },
  ];
  const CATEGORIES: Record<string, { names: string[]; covers: string[]; seated?: boolean }> = {
    music: { names: ["Sungura Spectacular", "Afrobeat Live", "Amapiano Sessions", "Jazz Under Stars", "Rumba Nights", "Reggae Roast", "Hip Hop Cypher", "Maskuri Extravaganza"], covers: ["/events/art-afrobeats.png", "/events/art-amapiano.png", "/events/art-jazz.png", "/events/art-sungura.png", "/events/art-reggae.png", "/events/art-hiphop.png"] },
    festivals: { names: ["Spring Family Festival", "Youth Arts Festival", "Heritage Food & Music Fest", "Countdown Festival", "Street Culture Fest"], covers: ["/events/art-festival.png", "/events/art-family.png"] },
    comedy: { names: ["Comedy Sessions", "Laugh Riot", "Stand-Up Fridays", "The Roast Room"], covers: ["/events/art-comedy.png"] },
    sports: { names: ["Castle Derby", "Champions Cup Night", "Rugby Sevens Series", "Boxing Title Night", "Athletics Meet"], covers: ["/events/art-sports.png"], seated: true },
    faith: { names: ["Praise & Worship Night", "Gospel Explosion", "All-Night Prayer Convention", "Youth Revival", "Sunday Glory Live"], covers: ["/events/art-gospel.png"] },
    arts: { names: ["Theatre Premiere", "Poetry & Expression", "Dance Ensemble Gala", "Art Exhibition Evening"], covers: ["/events/art-theatre.png", "/events/art-jazz.png"], seated: true },
  };
  const ORGANIZERS = ["Mhamba Live", "Kasi Laughs", "Baobab Events", "Sunbird Promotions", "Unity Faith Ministries", "Mzansi Nights", "Great Zimbabwe Arts", "Delta Entertainment", "Cape Concert Co.", "Jabulani Festivals"];
  const MONTHS = [3, 4, 5, 6, 7, 8, 9]; // the Phase 1 window
  const usedSlugs = new Set<string>();
  const out: SeedEvent[] = [];

  for (let i = 0; out.length < 92; i++) {
    const city = pick(CITIES);
    const catKeys = Object.keys(CATEGORIES);
    const cat = pick(catKeys);
    const catDef = CATEGORIES[cat];
    const name = pick(catDef.names);
    const ordinal = i + 1;
    const title = `${name} №${ordinal}`;
    const slugBase = `${city.city}-${name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const slug = `${slugBase}-${String(ordinal).padStart(2, "0")}`;
    if (usedSlugs.has(slug)) continue;
    usedSlugs.add(slug);

    const isZW = city.country === "ZW";
    const month = pick(MONTHS);
    const day = between(1, 28);
    const hour = pick([15, 17, 18, 19, 20]);
    const startsAt = `2027-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00+02:00`;

    const seated = !!catDef.seated;
    const zoneCount = between(1, 3);
    const zones = Array.from({ length: zoneCount }, (_, z) => ({
      id: `zone_${slug}_z${z + 1}`,
      name: seated ? ["Stalls", "Balcony", "Box"][z] ?? `Section ${z + 1}` : ["Main Floor", "Golden Circle", "VIP Deck"][z] ?? `Zone ${z + 1}`,
    }));
    const tierNames = isZW
      ? ["Early Bird", "Standard", "VIP", "VIP Meet & Greet"]
      : ["Early Bird", "Standard", "Golden Circle", "VIP Meet & Greet"];
    const tierCount = between(1, Math.min(4, zoneCount + 1));
    const basePrice = isZW ? between(800, 6000) : between(12000, 65000);
    const tiers: SeedTier[] = Array.from({ length: tierCount }, (_, t) => ({
      id: `tier_${slug}_t${t + 1}`,
      zone: zones[Math.min(t, zoneCount - 1)].id,
      name: tierNames[t],
      price: basePrice * (t + 1) + (isZW ? 500 : 5000) * t,
      remaining: between(60, 1200),
    }));

    out.push({
      id: `evt_gen_${String(ordinal).padStart(3, "0")}`,
      slug,
      title,
      category: cat,
      city: city.city,
      country: city.country,
      venue: pick(city.venues),
      starts_at: startsAt,
      organizer: pick(ORGANIZERS),
      cover: pick(catDef.covers),
      description: `${title} — live at ${city.city}. All-in pricing from the first tap: ticket, service fee and payment cost itemized before checkout. Doors 60 minutes early; rotating-code passes on your phone.`,
      currency: isZW ? "USD" : "ZAR",
      artist_share_bps: pick([0, 500, 1000]),
      venue_share_bps: pick([0, 300, 700]),
      venue_map: {
        version: 1,
        kind: seated ? "seated" : "ga",
        sections: zones.map((z, zI) => ({
          id: `s${zI + 1}`, name: z.name, kind: seated ? "seated" : "ga",
          ...(seated ? { rows: between(8, 16), seats_per_row: between(16, 30) } : {}),
          zone: z.name,
        })),
      },
      zones,
      tiers,
    });
  }
  return out;
})();

export function seed() {
  const all = [...EVENTS, ...MARKET_EVENTS, ...GEN];
  const tx = db.transaction(() => {
    for (const table of [
      // schema v2.4 children (Amendments 01 + 02 — partner keys + usage log,
      // webhook subscriptions + deliveries + sink, clients + corporate_orders
      // + client_notes) — MUST lead the reset for the same reason as v2.2
      // below: corporate_orders references orders + clients, client_notes
      // references clients. Found 2026-11-24 (Step 4 battery prep): after the
      // corporate-console demo placed real rows, POST /api/admin/reseed threw
      // SQLITE_CONSTRAINT_FOREIGNKEY on DELETE FROM orders — the v2.4 tables
      // were never added to this reset, so any reseed after corporate usage
      // 500'd forever. Children first; the vaults (drill_runs, recon_runs,
      // runway_decisions, artifact_runs) stay immune as designed.
      "corporate_orders", "client_notes", "clients",
      "partner_key_calls", "partner_keys",
      "webhook_deliveries", "webhook_subscriptions", "webhook_sink_log",
      // schema v2.2 children (P2-S7: promo codes + group shares) — MUST lead
      // the reset: group_share_rights → group_shares/admission_rights,
      // promo_redemptions → promo_codes/orders, promo_codes → events. Found
      // 2026-11-25: a promo code row (P2-S7 demo) made DELETE FROM events
      // throw SQLITE_CONSTRAINT_FOREIGNKEY, rolling back the whole boot seed
      // (the "dead checkout" layer of the dead-interface regression).
      "group_share_rights", "group_shares", "promo_redemptions", "promo_codes",
      // S8 POS/payout/fraud state (children first — they reference events,
      // tiers and users, which are reset below). drill_runs and recon_runs
      // stay immune: the immutable evidence vaults.
      "payouts", "fraud_events",
      // S7 door-list/comps state (children first — they reference events,
      // tiers and allocations, which are reset below)
      "door_list_entries", "comp_requests",
      "scan_keys", "scans", "revocations", "resale_listings", "admission_rights", "ledger_postings", "ledger_events",
      "webhook_receipts", "intents", "holds", "orders", "queue_tickets", "captcha",
      "allocations", // S3 comp/holdback pools belong to the reset
      "seats", // v2.7 (row 8): the per-seat display layer belongs to the reset (children of tiers)
      "tiers", "zones", "events", "users", "psp_report", "bank_statement", "rails_state",
      "refunds", // S5: refunds projection belongs to the reset (journal is wiped too);
      // recon_runs is deliberately NOT here: like drill_runs it is the
      // immutable evidence vault — dated proof of what the daily recon said
      // when it filed, immune to demo resets,
      // field-kit demo state (references events — belongs to the reset);
      // drill_runs is deliberately NOT here: it is the immutable evidence vault
      "pos_sales", "cash_floats", "field_exceptions", "field_batches", "field_devices",
    ]) {
      db.run(`DELETE FROM ${table}`);
    }

    const users: [string, string, string, string, string][] = [
      ["u_fan", "fan@tickethive.africa", "Tariro (Fan)", "fan", "demo-fan"],
      ["u_promoter", "promoter@tickethive.africa", "Kudzai (Promoter)", "promoter", "demo-promoter"],
      ["u_staff", "staff@tickethive.africa", "Sipho (Gate Staff)", "staff", "demo-staff"],
      ["u_admin", "admin@tickethive.africa", "Thandi (Admin)", "admin", "demo-admin"],
      ["u_drill", "drill@tickethive.africa", "Naledi (Ops Drill Runner)", "admin", "demo-drill"],
      // The G5 LOI cohort (schema v1.9 + v2.1): 40 Wave-1 anchor promoters
      // + the 24 KE/NG/GH anchors (market-entries.ts) — one promoter user
      // each. Mirrors the static loi_promoters register seeded in db.ts
      // (u_loi_01..64).
      ...Array.from({ length: 64 }, (_, i) => {
        const n = String(i + 1).padStart(2, "0");
        return [`u_loi_${n}`, `loi${n}@promoters.tickethive.africa`, `LOI Promoter ${n}`, "promoter", `demo-loi-${n}`] as [string, string, string, string, string];
      }),
    ];
    for (const u of users) {
      db.run("INSERT INTO users (id, email, name, role, token) VALUES (?,?,?,?,?)", u);
    }

    for (const e of all) {
      /* LR03 §3 (publication lifecycle): seeded events carry the publication
       * axis EXPLICITLY — the accepted demo catalog is born PUBLISHED, DRILL
       * fixtures are born UNPUBLISHED. The compatibility backfill is a
       * one-time legacy migration (marker-guarded) and must never be the
       * thing that decides a fresh seed's visibility. */
      const isDrill = (e.status ?? "ON_SALE") === "DRILL";
      db.run(
        `INSERT INTO events (id, slug, title, category, city, country, market, venue, starts_at,
          organizer, cover, description, currency, transfer_enabled, artist_share_bps, venue_share_bps, status, venue_map_json,
          publication_status, published_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          e.id, e.slug, e.title, e.category, e.city, e.country, e.country, e.venue, e.starts_at,
          e.organizer, e.cover ?? `/events/${e.slug}.svg`, e.description, e.currency,
          e.transfer_enabled === false ? 0 : 1, e.artist_share_bps ?? 0, e.venue_share_bps ?? 0,
          e.status ?? "ON_SALE",
          JSON.stringify(e.venue_map ?? {
            version: 1,
            kind: "ga",
            sections: e.zones.map((z, i) => ({ id: `s${i + 1}`, name: z.name, kind: "ga", zone: z.name })),
          }),
          isDrill ? "UNPUBLISHED" : "PUBLISHED",
          isDrill ? null : new Date().toISOString().replace(/\.\d{3}Z$/, "Z")
        ],
      );
      for (const z of e.zones) {
        db.run("INSERT INTO zones (id, event_id, name) VALUES (?,?,?)", [z.id, e.id, z.name]);
      }
      for (const t of e.tiers) {
        db.run(
          "INSERT INTO tiers (id, event_id, zone_id, name, price_minor, remaining, capacity, per_order_limit) VALUES (?,?,?,?,?,?,?,4)",
          [t.id, e.id, t.zone, t.name, t.price, t.remaining, t.remaining],
        );
      }
      // v2.7 (floor row 8): the seat-level demo house — the structured JSON
      // map derives REAL seat rows and the map IS the inventory (remaining ==
      // seat count per seated tier, set together by seedSeatsForEvent)
      if (e.venue_map?.seat_level) {
        const n = seedSeatsForEvent(e.id, e.venue_map);
        console.log(`[seed] seat-level house ${e.slug}: ${n} seat rows derived from the venue map`);
      }
    }

    for (const rail of ["paynow", "paystack", "stripe", "paypal", "ozow", "cash", "mpesa", "flutterwave", "paystack_ng", "momo"]) {
      db.run("INSERT INTO rails_state (rail) VALUES (?)", [rail]);
    }
    // The conversational-channel webhook wall (channels.ts initChannelState
    // creates this row at module load — but THIS reset just wiped rails_state,
    // and a hot reload does not re-run module init, so without recreating it
    // here every bumpWall() UPDATE no-ops and P2W1's forged/dedup counter
    // reads crash on a missing row. Found 2026-11-24 during the Step 4
    // battery: post-reseed P2W1 FAILed 2/10 steps on exactly this).
    db.run("INSERT OR IGNORE INTO rails_state (rail, captures, deduped_webhooks, intents, rejected_webhooks) VALUES ('whatsapp',0,0,0,0)");
  });
  tx();
  const seated = all.filter((e) => e.venue_map?.kind === "seated").length;
  const seatHouses = all.filter((e) => e.venue_map?.seat_level).length;
  console.log(`[seed] ${all.length} events (${EVENTS.length} curated incl. 8 lighthouses + the seat-level jazz house + ${MARKET_EVENTS.length} KE/NG/GH market anchors + ${GEN.length} generated · ${seated} seated venue maps · ${seatHouses} seat-level houses with real seat rows (row 8)) · ${5 + 64} RBAC users (incl. the 64-LOI promoter cohort) · cash rail + schema v2.7 ready at ${now()}`);
}

/** Boot path: destructive seed ONLY when the database is empty. `bun --hot`
 * re-runs module load on every code edit — an unconditional seed() there
 * wiped live sessions mid-flight (found 2026-11-21 during field-kit browser
 * verification). Explicit resets go through POST /api/admin/reseed.
 *
 * 2026-11-25 fresh-boot fix: the emptiness check used to key on events>0 —
 * but db.ts module load (which runs FIRST, before this file) idempotently
 * lands the KE/NG/GH market anchors via seedMarketEntries, so a FRESH
 * database already had 5 events by the time this ran: the full seed was
 * skipped and the RBAC cast (demo-fan/admin/staff) + curated catalog never
 * landed — every authenticated fan call 401'd (the "dead checkout" layer of
 * the dead-interface regression). The check now keys on u_fan, a marker only
 * seed() creates; market anchors alone can no longer defeat it. */
export function seedIfEmpty() {
  const fan = db.query("SELECT COUNT(*) AS c FROM users WHERE id = 'u_fan'").get() as { c: number };
  if (fan.c > 0) {
    const events = db.query("SELECT COUNT(*) AS c FROM events").get() as { c: number };
    console.log(`[seed] ${events.c} events + the core RBAC cast already present — boot seed skipped (hot reload preserves state)`);
    return;
  }
  seed();
}
