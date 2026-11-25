/**
 * TicketHive public taxonomy (R2/R3 shared data contract, D-R1/D-R2).
 * TM-patterned information architecture (5 families · POPULAR shortlist ·
 * DISCOVER MORE alphabetical · catch-all · A–Z), with TicketHive's OWN
 * ZW/ZA-first content (no copied US classifications). Engine categories are
 * the truth layer: each family/genre maps to the real event vocabulary
 * (music | festivals | comedy | sports | faith | arts) so filters run over
 * LIVE inventory; genres with no live events render honest empty states.
 *
 * SINGLE-WRITER: A0 owns this file (D-R1 configurable default — founder may
 * edit the lists; no code changes required).
 */

import type { MarketCode } from "@/lib/engine";

export type FamilySlug = "concerts" | "sports" | "arts" | "family";

export interface TaxonomyEntry {
  slug: string;
  name: string;
  /** engine event categories this entry matches (truth layer) */
  engineCategories: string[];
  /** client-side refinement keywords (matched against title/organizer, lowercase) */
  keywords?: string[];
  popular?: boolean;
}

export interface CityEntry {
  slug: string;
  name: string;
  country: string;
  market: MarketCode;
  popular?: boolean;
}

export interface Family {
  slug: FamilySlug;
  label: string;
  engineCategories: string[];
  /** mega-menu curated shortlist (5-6) shown above the fold */
  popular: TaxonomyEntry[];
  /** full alphabetical directory shown below the divider */
  discoverMore: TaxonomyEntry[];
}

/* ---------------- Concerts (D-R1 default — TM-patterned, ours in content) ---------------- */

const CONCERT_GENRES: TaxonomyEntry[] = [
  { slug: "sungura", name: "Sungura", engineCategories: ["music"], keywords: ["sungura", "mokoomba"], popular: true },
  { slug: "zimdancehall", name: "Zimdancehall", engineCategories: ["music"], keywords: ["zimdancehall", "dancehall"], popular: true },
  { slug: "amapiano", name: "Amapiano", engineCategories: ["music"], keywords: ["amapiano", "piano"], popular: true },
  { slug: "gospel", name: "Gospel", engineCategories: ["faith"], keywords: ["gospel", "worship", "praise"], popular: true },
  { slug: "afrobeats", name: "Afrobeats", engineCategories: ["music"], keywords: ["afrobeats", "afro"], popular: true },
  { slug: "hiphop", name: "Hip-Hop & Rap", engineCategories: ["music"], keywords: ["hip-hop", "hip hop", "rap"], popular: true },
  { slug: "house", name: "House", engineCategories: ["music"], keywords: ["house", "deep house"] },
  { slug: "kwaito", name: "Kwaito", engineCategories: ["music"], keywords: ["kwaito"] },
  { slug: "jazz", name: "Jazz", engineCategories: ["music", "arts"], keywords: ["jazz", "afro-jazz"] },
  { slug: "rnb", name: "R&B & Soul", engineCategories: ["music"], keywords: ["r&b", "soul"] },
  { slug: "reggae", name: "Reggae", engineCategories: ["music"], keywords: ["reggae", "roots"] },
  { slug: "pop", name: "Pop", engineCategories: ["music"], keywords: ["pop"] },
  { slug: "rock", name: "Rock", engineCategories: ["music"], keywords: ["rock"] },
  { slug: "alternative", name: "Alternative", engineCategories: ["music"], keywords: ["alternative", "indie"] },
  { slug: "metal", name: "Metal", engineCategories: ["music"], keywords: ["metal"] },
  { slug: "classical", name: "Classical", engineCategories: ["arts"], keywords: ["classical", "orchestra", "philharmonic"] },
  { slug: "traditional", name: "Traditional & Heritage", engineCategories: ["music", "arts"], keywords: ["traditional", "heritage", "umxhakwe", "mbira"] },
  { slug: "world", name: "World", engineCategories: ["music"], keywords: ["world"] },
  { slug: "choir", name: "Choir & Choral", engineCategories: ["faith", "arts"], keywords: ["choir", "choral"] },
  { slug: "dance-electronic", name: "Dance / Electronic", engineCategories: ["music"], keywords: ["electronic", "dj", "edm"] },
  { slug: "latin", name: "Latin", engineCategories: ["music"], keywords: ["latin", "salsa"] },
  { slug: "acoustic", name: "Acoustic & Unplugged", engineCategories: ["music"], keywords: ["acoustic", "unplugged"] },
  { slug: "other-music", name: "More Music", engineCategories: ["music"] },
];

/* ---------------- Sports (ours: the sports that actually play here) ---------------- */

const SPORTS_GENRES: TaxonomyEntry[] = [
  { slug: "soccer", name: "Soccer", engineCategories: ["sports"], keywords: ["soccer", "football", "fc", "united", "dynamos", "highlanders", "warriors"], popular: true },
  { slug: "rugby", name: "Rugby", engineCategories: ["sports"], keywords: ["rugby", "sevens", "springboks", "sables"], popular: true },
  { slug: "cricket", name: "Cricket", engineCategories: ["sports"], keywords: ["cricket", "t20"], popular: true },
  { slug: "basketball", name: "Basketball", engineCategories: ["sports"], keywords: ["basketball", "hoops"], popular: true },
  { slug: "boxing", name: "Boxing", engineCategories: ["sports"], keywords: ["boxing", "fight"], popular: true },
  { slug: "mma", name: "MMA & Martial Arts", engineCategories: ["sports"], keywords: ["mma", "martial", "karate", "taekwondo"] },
  { slug: "athletics", name: "Athletics", engineCategories: ["sports"], keywords: ["athletics", "marathon", "track"] },
  { slug: "netball", name: "Netball", engineCategories: ["sports"], keywords: ["netball"] },
  { slug: "tennis", name: "Tennis", engineCategories: ["sports"], keywords: ["tennis"] },
  { slug: "golf", name: "Golf", engineCategories: ["sports"], keywords: ["golf"] },
  { slug: "cycling", name: "Cycling", engineCategories: ["sports"], keywords: ["cycling", "cycle"] },
  { slug: "swimming", name: "Swimming", engineCategories: ["sports"], keywords: ["swimming", "gala"] },
  { slug: "volleyball", name: "Volleyball", engineCategories: ["sports"], keywords: ["volleyball"] },
  { slug: "motorsport", name: "Motorsport", engineCategories: ["sports"], keywords: ["motorsport", "rally", "race"] },
  { slug: "equestrian", name: "Equestrian & Polo", engineCategories: ["sports"], keywords: ["polo", "equestrian", "horse"] },
  { slug: "esports", name: "eSports", engineCategories: ["sports"], keywords: ["esports", "gaming"] },
  { slug: "other-sports", name: "More Sports", engineCategories: ["sports"] },
];

/* ---------------- Arts, Theatre & Comedy ---------------- */

const ARTS_GENRES: TaxonomyEntry[] = [
  { slug: "theatre", name: "Theatre", engineCategories: ["arts"], keywords: ["theatre", "play", "stage"], popular: true },
  { slug: "musicals", name: "Musicals", engineCategories: ["arts"], keywords: ["musical"], popular: true },
  { slug: "comedy", name: "Comedy", engineCategories: ["comedy"], keywords: ["comedy", "stand-up"], popular: true },
  { slug: "poetry", name: "Poetry & Spoken Word", engineCategories: ["arts"], keywords: ["poetry", "spoken"], popular: true },
  { slug: "dance", name: "Dance", engineCategories: ["arts"], keywords: ["dance", "ballet", "contemporary"] },
  { slug: "traditional-dance", name: "Traditional Dance", engineCategories: ["arts"], keywords: ["traditional", "jerusarema", "mbende"] },
  { slug: "opera", name: "Opera", engineCategories: ["arts"], keywords: ["opera"] },
  { slug: "classical-music", name: "Classical & Orchestral", engineCategories: ["arts", "music"], keywords: ["classical", "orchestra"] },
  { slug: "magic", name: "Magic & Illusion", engineCategories: ["arts"], keywords: ["magic", "illusion"] },
  { slug: "circus", name: "Circus & Specialty", engineCategories: ["arts"], keywords: ["circus"] },
  { slug: "exhibitions", name: "Fine Art & Exhibitions", engineCategories: ["arts"], keywords: ["exhibition", "gallery", "art"] },
  { slug: "film", name: "Film & Screenings", engineCategories: ["arts"], keywords: ["film", "cinema", "screening"] },
  { slug: "fashion", name: "Fashion", engineCategories: ["arts"], keywords: ["fashion", "runway"] },
  { slug: "cultural", name: "Cultural", engineCategories: ["arts", "festivals"], keywords: ["cultural", "culture", "heritage"] },
  { slug: "multimedia", name: "Multimedia", engineCategories: ["arts"], keywords: ["multimedia", "digital art"] },
  { slug: "variety", name: "Variety & Spectacular", engineCategories: ["arts"], keywords: ["variety", "spectacular"] },
  { slug: "workshops", name: "Workshops & Masterclasses", engineCategories: ["arts"], keywords: ["workshop", "masterclass"] },
];

/* ---------------- Family ---------------- */

const FAMILY_GENRES: TaxonomyEntry[] = [
  { slug: "childrens-music", name: "Children's Music", engineCategories: ["music"], keywords: ["children", "kids"], popular: true },
  { slug: "childrens-theatre", name: "Children's Theatre", engineCategories: ["arts"], keywords: ["children", "kids"], popular: true },
  { slug: "fairs-festivals", name: "Fairs & Festivals", engineCategories: ["festivals"], keywords: ["fair", "festival"], popular: true },
  { slug: "circus-family", name: "Circus & Specialty Acts", engineCategories: ["arts"], keywords: ["circus"] },
  { slug: "magic-family", name: "Magic & Illusion", engineCategories: ["arts"], keywords: ["magic"] },
  { slug: "puppetry", name: "Puppetry", engineCategories: ["arts"], keywords: ["puppet"] },
  { slug: "ice-shows", name: "Ice Shows", engineCategories: ["arts"], keywords: ["ice"] },
  { slug: "family-film", name: "Family Film", engineCategories: ["arts"], keywords: ["family", "film"] },
  { slug: "workshops-family", name: "Educational & Workshops", engineCategories: ["arts", "festivals"], keywords: ["workshop", "educational"] },
];

/* ---------------- The five nav families ---------------- */

export const FAMILIES: Family[] = [
  {
    slug: "concerts",
    label: "Concerts",
    engineCategories: ["music", "faith"],
    popular: CONCERT_GENRES.filter((g) => g.popular),
    discoverMore: CONCERT_GENRES,
  },
  {
    slug: "sports",
    label: "Sports",
    engineCategories: ["sports"],
    popular: SPORTS_GENRES.filter((g) => g.popular),
    discoverMore: SPORTS_GENRES,
  },
  {
    slug: "arts",
    label: "Arts, Theatre & Comedy",
    engineCategories: ["arts", "comedy"],
    popular: ARTS_GENRES.filter((g) => g.popular),
    discoverMore: ARTS_GENRES,
  },
  {
    slug: "family",
    label: "Family",
    engineCategories: ["festivals", "arts"],
    popular: FAMILY_GENRES.filter((g) => g.popular),
    discoverMore: FAMILY_GENRES,
  },
];

export function familyBySlug(slug: string | undefined): Family | undefined {
  return FAMILIES.find((f) => f.slug === slug);
}

export function genreBySlug(family: FamilySlug | undefined, slug: string | undefined): TaxonomyEntry | undefined {
  if (!family || !slug) return undefined;
  return familyBySlug(family)?.discoverMore.find((g) => g.slug === slug);
}

/** Does this event summary belong to a taxonomy entry? (engine categories +
 * keyword refinement over title/organizer — truthful: no match, no listing.) */
export function eventMatchesGenre(ev: { category: string; title: string; organizer?: string }, entry: TaxonomyEntry): boolean {
  if (entry.engineCategories.length === 0) return false;
  const cat = ev.category.toLowerCase();
  if (!entry.engineCategories.includes(cat)) return false;
  if (!entry.keywords || entry.keywords.length === 0) return true;
  const hay = `${ev.title} ${ev.organizer ?? ""}`.toLowerCase();
  return entry.keywords.some((k) => hay.includes(k));
}

/* ---------------- The city directory (D-R2: real ZW + ZA first) ---------------- */

export const CITIES: CityEntry[] = [
  // Zimbabwe — live market
  { slug: "harare", name: "Harare", country: "Zimbabwe", market: "ZW", popular: true },
  { slug: "bulawayo", name: "Bulawayo", country: "Zimbabwe", market: "ZW", popular: true },
  { slug: "victoria-falls", name: "Victoria Falls", country: "Zimbabwe", market: "ZW" },
  { slug: "mutare", name: "Mutare", country: "Zimbabwe", market: "ZW" },
  { slug: "gweru", name: "Gweru", country: "Zimbabwe", market: "ZW" },
  { slug: "masvingo", name: "Masvingo", country: "Zimbabwe", market: "ZW" },
  // South Africa — live market
  { slug: "johannesburg", name: "Johannesburg", country: "South Africa", market: "ZA", popular: true },
  { slug: "cape-town", name: "Cape Town", country: "South Africa", market: "ZA", popular: true },
  { slug: "durban", name: "Durban", country: "South Africa", market: "ZA", popular: true },
  { slug: "pretoria", name: "Pretoria", country: "South Africa", market: "ZA" },
  { slug: "gqeberha", name: "Gqeberha (Port Elizabeth)", country: "South Africa", market: "ZA" },
  { slug: "bloemfontein", name: "Bloemfontein", country: "South Africa", market: "ZA" },
];

/** Other live markets' anchor cities (shown in the directory as a separate
 * section — live inventory exists; Wave-2 licensing gates new ZW/ZA+ cities). */
export const OTHER_MARKET_CITIES: CityEntry[] = [
  { slug: "nairobi", name: "Nairobi", country: "Kenya", market: "KE" },
  { slug: "lagos", name: "Lagos", country: "Nigeria", market: "NG" },
  { slug: "accra", name: "Accra", country: "Ghana", market: "GH" },
];

export const POPULAR_CITIES = CITIES.filter((c) => c.popular);

export function cityBySlug(slug: string | undefined): CityEntry | undefined {
  if (!slug) return undefined;
  return [...CITIES, ...OTHER_MARKET_CITIES].find((c) => c.slug === slug);
}
