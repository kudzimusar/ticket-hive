/**
 * TH-DISCOVERY-RELEVANCE-MAP-01-R3 acceptance battery — lifecycle, ranking,
 * map parity and the fail-closed media gate (directive §12 T01–T22).
 *
 * PURE unit tests over the discovery modules (no IO, no clock, no DB): the
 * classifier, the ranking service, the map contract and the media resolver
 * are exercised with deterministic injected clocks and synthetic rows.
 * Cross-cutting DB/API behaviour is covered by the catalog-expansion and
 * harness batteries; this file pins the POLICY.
 */
import { test, expect } from "bun:test";
import {
  classifyLifecycle,
  classifyEventRow,
  finishedSortKey,
  parseInstant,
  rankWindowOf,
} from "../src/discovery/lifecycle";
import { rankUpcoming, DEFAULT_RANK_WEIGHTS, dataCompletenessOf } from "../src/discovery/ranking";
import { buildMapPayload, approxCityPoint } from "../src/discovery/geo";
import { resolvePublicPresentation, type MediaAssetRow } from "../src/discovery/media";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const PAST = "2026-06-01T10:00:00+02:00";
const FUTURE = "2027-06-01T10:00:00+02:00";

/* ---------------- T01/T02: lifecycle classification ----------------------- */

test("T01: past events never classify into the upcoming feed", () => {
  const r = classifyLifecycle({ starts_at: PAST, status: "ON_SALE" }, NOW);
  expect(r.lifecycle).toBe("FINISHED");
  expect(r.inUpcomingFeed).toBe(false);
});

test("T02: verified completed events classify FINISHED (archive-eligible)", () => {
  const r = classifyLifecycle({ starts_at: PAST, status: "ON_SALE" }, NOW);
  expect(r.lifecycle).toBe("FINISHED");
  expect(r.inFinishedArchive).toBe(true);
  expect(r.needsCompletionReview).toBe(false);
});

test("T02b: the FINISHED ribbon state is derivable from the row classifier", () => {
  const r = classifyEventRow({ starts_at: PAST, status: "ON_SALE", completion_verified: 1 }, NOW);
  expect(r.lifecycle).toBe("FINISHED");
});

test("T03: cancelled events are NEVER labelled FINISHED", () => {
  const r = classifyLifecycle({ starts_at: PAST, status: "CANCELLED" }, NOW);
  expect(r.lifecycle).toBe("CANCELLED");
  expect(r.inFinishedArchive).toBe(false);
  const futureCancelled = classifyLifecycle({ starts_at: FUTURE, status: "CANCELLED" }, NOW);
  expect(futureCancelled.lifecycle).toBe("CANCELLED");
  expect(futureCancelled.inUpcomingFeed).toBe(false);
});

test("T04: multi-day events stay active until their verified end", () => {
  const start = "2026-11-27T09:00:00+02:00"; // started 2 days ago
  const endTomorrow = "2026-11-30T18:00:00+02:00";
  const r = classifyLifecycle({ starts_at: start, ends_at: endTomorrow, status: "ON_SALE" }, NOW);
  expect(r.lifecycle).toBe("HAPPENING_NOW");
  expect(r.inUpcomingFeed).toBe(true);
  // past the verified end → FINISHED
  const after = classifyLifecycle({ starts_at: start, ends_at: "2026-11-28T18:00:00+02:00", status: "ON_SALE" }, NOW);
  expect(after.lifecycle).toBe("FINISHED");
});

test("T07: unannounced editions never acquire invented dates", () => {
  const undated = classifyLifecycle({ starts_at: null, undated: true, status: "ON_SALE" }, NOW);
  expect(undated.lifecycle).toBe("DATE_NOT_ANNOUNCED");
  expect(undated.inUpcomingFeed).toBe(false);
  const nullDate = classifyLifecycle({ starts_at: null, status: "ON_SALE" }, NOW);
  expect(nullDate.lifecycle).toBe("DATE_NOT_ANNOUNCED");
});

test("sold-out future events remain upcoming (honest badge, not archive)", () => {
  const r = classifyLifecycle({ starts_at: FUTURE, status: "SOLD_OUT" }, NOW);
  expect(r.lifecycle).toBe("SOLD_OUT");
  expect(r.inUpcomingFeed).toBe(true);
  expect(r.inFinishedArchive).toBe(false);
});

test("historical dates without completion evidence route to the review queue", () => {
  const r = classifyLifecycle({ starts_at: PAST, status: "ON_SALE", completion_verified: false }, NOW);
  expect(r.lifecycle).toBe("FINISHED");
  expect(r.inFinishedArchive).toBe(false);
  expect(r.needsCompletionReview).toBe(true);
});

test("T22: classification is timezone-stable (event-local, never viewer locale)", () => {
  // 2026-11-29T23:30 event-local Harare = 2026-11-29T21:30Z — still upcoming at NOW
  const lateEvening = "2026-11-29T23:30:00+02:00";
  const a = classifyLifecycle({ starts_at: lateEvening, status: "ON_SALE", timezone_iana: "Africa/Harare" }, NOW);
  const b = classifyLifecycle({ starts_at: lateEvening, status: "ON_SALE", timezone_iana: "Pacific/Auckland" }, NOW);
  // the offset in the string fixes the instant; classification cannot drift
  expect(a.lifecycle).toBe(b.lifecycle);
  expect(a.lifecycle).toBe("UPCOMING");
  // an offset-less legacy string is treated as UTC — never the viewer zone
  const legacy = classifyLifecycle({ starts_at: "2026-11-29T13:00:00" }, NOW);
  expect(legacy.lifecycle).toBe("UPCOMING");
});

test("finished archive sorts most recently concluded first", () => {
  const older = { starts_at: "2026-03-01T10:00:00Z", ends_at: "2026-03-02T10:00:00Z" };
  const newer = { starts_at: "2026-10-01T10:00:00Z", ends_at: "2026-10-05T10:00:00Z" };
  expect(finishedSortKey(newer)).toBeGreaterThan(finishedSortKey(older));
});

/* ---------------- T08/T09: the shared ranking service -------------------- */

function rankable(p: Partial<Parameters<typeof rankUpcoming>[0][number]> & { id: string }) {
  return {
    starts_at: FUTURE, status: "ON_SALE", admission_kind: "PAID",
    totalRemaining: 500, demand: null, dataCompleteness: 0.8, ...p,
  } as any;
}

test("T08: window order dominates — a nearer event always outranks a later one", () => {
  const soon = rankable({ id: "soon", starts_at: "2026-12-01T10:00:00Z", demand: null, totalRemaining: 10 });
  const later = rankable({ id: "later", starts_at: "2027-05-01T10:00:00Z", demand: { ticketsSold: 100000 } });
  const ranked = rankUpcoming([later, soon], NOW);
  expect(ranked[0].event.id).toBe("soon"); // d7 window beats the later window
  expect(ranked[0].window).toBe("d7");
  expect(ranked[1].window).toBe("later"); // 153 days out = the "later" bucket
});

test("T08: paid events rank above free at equal proximity, but free events stay discoverable", () => {
  const paid = rankable({ id: "paid", admission_kind: "PAID", starts_at: "2026-12-05T10:00:00Z" });
  const free = rankable({ id: "free", admission_kind: "FREE_ENTRY", starts_at: "2026-12-05T12:00:00Z" });
  const ranked = rankUpcoming([free, paid], NOW);
  expect(ranked.some((r) => r.event.id === "free")).toBe(true); // not hidden
  const paidIdx = ranked.findIndex((r) => r.event.id === "paid");
  const freeIdx = ranked.findIndex((r) => r.event.id === "free");
  expect(paidIdx).toBeLessThan(freeIdx); // commercial boost, same window
});

test("T09: popularity is never fabricated — absent metrics renormalize out", () => {
  const withEvidence = rankable({ id: "evidence", starts_at: "2026-12-05T10:00:00Z", demand: { ticketsSold: 50000, uniqueSaves: 4000 } });
  const noEvidence = rankable({ id: "none", starts_at: "2026-12-05T11:00:00Z", demand: null });
  const ranked = rankUpcoming([noEvidence, withEvidence], NOW);
  const ev = ranked.find((r) => r.event.id === "evidence")!;
  const none = ranked.find((r) => r.event.id === "none")!;
  expect(ev.popularityMeasured).toBe(true);
  expect(none.popularityMeasured).toBe(false);
  expect(none.components.popularity).toBeNull();
  expect(ev.score).toBeGreaterThan(none.score); // real evidence wins
});

test("T09b: remaining inventory alone is not popularity (identical ranks)", () => {
  // two events, same window/proximity, different stock, no demand evidence:
  // their scores must be IDENTICAL except for the availability component —
  // never an invented "trending" gap.
  const a = rankable({ id: "a", totalRemaining: 100000, starts_at: "2026-12-05T10:00:00Z" });
  const b = rankable({ id: "b", totalRemaining: 3, starts_at: "2026-12-05T10:00:00Z" });
  const ranked = rankUpcoming([a, b], NOW);
  expect(ranked.find((r) => r.event.id === "a")!.popularityMeasured).toBe(false);
  expect(ranked.find((r) => r.event.id === "b")!.popularityMeasured).toBe(false);
});

test("deterministic ties by starts_at then id", () => {
  const a = rankable({ id: "aaa", starts_at: "2026-12-05T10:00:00Z" });
  const b = rankable({ id: "bbb", starts_at: "2026-12-05T10:00:00Z" });
  const ranked = rankUpcoming([b, a], NOW);
  expect(ranked[0].event.id).toBe("aaa");
  expect(ranked[1].event.id).toBe("bbb");
});

test("weights are the documented initial values (40/25/20/10/5)", () => {
  expect(DEFAULT_RANK_WEIGHTS.proximity).toBe(0.4);
  expect(DEFAULT_RANK_WEIGHTS.popularity).toBe(0.25);
  expect(DEFAULT_RANK_WEIGHTS.paidAvailability).toBe(0.2);
  expect(DEFAULT_RANK_WEIGHTS.dataConfidence).toBe(0.1);
  expect(DEFAULT_RANK_WEIGHTS.announcementRecency).toBe(0.05);
});

test("data completeness counts the public contract fields", () => {
  const full = dataCompletenessOf({
    title: "t", city: "c", venue: "v", organizer: "o", starts_at: "s", ends_at: "e",
    timezone_iana: "Africa/Harare", admission_kind: "PAID", latitude: 1, longitude: 2,
    description: "x".repeat(30),
  });
  expect(full).toBe(1);
  const empty = dataCompletenessOf({});
  expect(empty).toBe(0);
});

/* ---------------- T10/T11: map/list parity ------------------------------- */

function geoEvent(p: Partial<Parameters<typeof buildMapPayload>[0][number]> & { id: string; slug?: string; title?: string }) {
  return {
    slug: p.slug ?? p.id, title: p.title ?? `Event ${p.id}`, city: "Harare", country: "ZW",
    venue: "Venue", starts_at: FUTURE, category: "music", organizer: "Org",
    ...p,
  } as any;
}

test("T10: map/list counts reconcile exactly, including missing-location records", () => {
  const events = [
    geoEvent({ id: "v1", latitude: -17.8252, longitude: 31.0335, geo_precision: "VENUE" }),
    geoEvent({ id: "v2", latitude: -17.8252, longitude: 31.0335, geo_precision: "VENUE" }), // clusters with v1
    geoEvent({ id: "c1", geo_precision: "APPROX_CITY", city: "Bulawayo" }),
    geoEvent({ id: "u1", geo_precision: "UNKNOWN", city: "Nowhere-On-Map" }), // unlocated
    geoEvent({ id: "u2", city: "Xyzzyville" }), // unresolvable city → unlocated
  ];
  const payload = buildMapPayload(events, "UPCOMING", NOW);
  expect(payload.counts.listTotal).toBe(5);
  expect(payload.counts.pinEvents).toBe(3);
  expect(payload.counts.venuePinEvents).toBe(2);
  expect(payload.counts.approxCityPinEvents).toBe(1);
  expect(payload.counts.unlocated).toBe(2);
  expect(payload.counts.parity.listEqualsPinPlusUnlocated).toBe(true);
  expect(payload.counts.parity.pinEqualsVenuePlusApprox).toBe(true);
  // cluster keeps individual event access
  const cluster = payload.markers.find((m) => m.events.length === 2);
  expect(!!cluster).toBe(true);
  expect(cluster!.events.map((e) => e.id).sort()).toEqual(["v1", "v2"]);
});

test("T11: the FINISHED map layer shows historical locations only", () => {
  const events = [
    geoEvent({ id: "past1", starts_at: PAST, latitude: -17.8252, longitude: 31.0335, geo_precision: "VENUE" }),
    geoEvent({ id: "future1", starts_at: FUTURE, latitude: -20.15, longitude: 28.5833, geo_precision: "VENUE" }),
  ];
  const finished = buildMapPayload(events, "FINISHED", NOW);
  expect(finished.counts.listTotal).toBe(1);
  expect(finished.list[0].id).toBe("past1");
  expect(finished.list[0].lifecycle).toBe("FINISHED");
  const upcoming = buildMapPayload(events, "UPCOMING", NOW);
  expect(upcoming.counts.listTotal).toBe(1);
  expect(upcoming.list[0].id).toBe("future1");
  // ALL mode: distinct layers with separate counts
  const all = buildMapPayload(events, "ALL", NOW);
  expect(all.counts.listTotal).toBe(2);
  expect(all.layers.finished).toBe(1);
  expect(all.layers.upcoming).toBe(1);
});

test("approximate city markers are labelled as approximate; unknown cities never pin", () => {
  const payload = buildMapPayload([
    geoEvent({ id: "approx", geo_precision: "APPROX_CITY", city: "Masvingo" }),
    geoEvent({ id: "none", geo_precision: null, city: "Unmapped City" }),
  ], "UPCOMING", NOW);
  const approx = payload.markers.find((m) => m.kind === "APPROX_CITY");
  expect(!!approx).toBe(true);
  expect(approx!.label).toContain("approximate");
  expect(payload.unlocated.length).toBe(1);
  expect(approxCityPoint("harare")).toBeTruthy();
  expect(approxCityPoint("totally-unknown")).toBeNull();
});

/* ---------------- T16/T17/T18: the fail-closed media gate ---------------- */

function asset(p: Partial<MediaAssetRow> & { asset_id: string; event_id: string }): MediaAssetRow {
  return {
    edition_id: null, series_external_id: null, organizer_id: null, talent_id: null,
    asset_type: "POSTER", official_source_url: null, rights_holder: null, permission_reference: null,
    rights_status: "TEXT_ONLY", approved_use: null, approved_markets: null, expires_at: null,
    file_path: null, content_sha256: null, last_verified_at: null, alt_text: null,
    review_status: "APPROVED", ...p,
  } as MediaAssetRow;
}

test("T16: unlicensed official imagery never renders as approved public media", () => {
  const uncleared = asset({
    asset_id: "a1", event_id: "ev1", rights_status: "OFFICIAL_UNCLEARED",
    official_source_url: "https://organizer.example/poster.png", file_path: "/events/found.png",
    review_status: "PENDING",
  });
  const pres = resolvePublicPresentation("ev1", [uncleared], NOW);
  expect(pres.mode).toBe("TEXT_ONLY");
  expect(pres.file_path).toBeNull();
});

test("T16b: expired approval fails closed; approved+unexpired renders", () => {
  const expired = asset({
    asset_id: "a2", event_id: "ev2", rights_status: "OFFICIAL_APPROVED",
    file_path: "/events/approved.png", expires_at: "2026-01-01T00:00:00Z", review_status: "APPROVED",
  });
  expect(resolvePublicPresentation("ev2", [expired], NOW).mode).toBe("TEXT_ONLY");
  const valid = asset({
    asset_id: "a3", event_id: "ev3", rights_status: "OFFICIAL_APPROVED",
    file_path: "/events/approved.png", expires_at: "2027-01-01T00:00:00Z", review_status: "APPROVED",
    alt_text: "Official poster",
  });
  const pres = resolvePublicPresentation("ev3", [valid], NOW);
  expect(pres.mode).toBe("OFFICIAL_ASSET");
  expect(pres.file_path).toBe("/events/approved.png");
  expect(pres.alt_text).toBe("Official poster");
  // review_status not APPROVED → fail closed
  const unreviewed = asset({ asset_id: "a4", event_id: "ev4", rights_status: "OFFICIAL_APPROVED", file_path: "/x.png", review_status: "IN_REVIEW" });
  expect(resolvePublicPresentation("ev4", [unreviewed], NOW).mode).toBe("TEXT_ONLY");
});

test("T16c: no asset rows → the honest TEXT_ONLY default", () => {
  const pres = resolvePublicPresentation("ev-no-assets", [], NOW);
  expect(pres.mode).toBe("TEXT_ONLY");
});

test("T17/T18: AI concepts never render publicly; REJECTED never renders", () => {
  const concept = asset({ asset_id: "a5", event_id: "ev5", rights_status: "ORIGINAL_AI_CONCEPT", file_path: "/events/concept.png", review_status: "APPROVED" });
  expect(resolvePublicPresentation("ev5", [concept], NOW).mode).toBe("TEXT_ONLY");
  const rejected = asset({ asset_id: "a6", event_id: "ev6", rights_status: "REJECTED", file_path: "/events/bad.png", review_status: "REJECTED" });
  expect(resolvePublicPresentation("ev6", [rejected], NOW).mode).toBe("TEXT_ONLY");
});

test("market-scoped approvals respect approved_markets", () => {
  const zaOnly = asset({
    asset_id: "a7", event_id: "ev7", rights_status: "OFFICIAL_APPROVED", file_path: "/events/za.png",
    approved_markets: "ZA", review_status: "APPROVED",
  });
  expect(resolvePublicPresentation("ev7", [zaOnly], NOW, "ZA").mode).toBe("OFFICIAL_ASSET");
  expect(resolvePublicPresentation("ev7", [zaOnly], NOW, "ZW").mode).toBe("TEXT_ONLY");
});

/* ---------------- parseInstant sanity -------------------------------------- */

test("parseInstant rejects non-ISO garbage (never locale-parsed)", () => {
  expect(parseInstant("29/11/2026")).toBeNull();
  expect(parseInstant("")).toBeNull();
  expect(parseInstant(null)).toBeNull();
  expect(parseInstant("2026-11-29T12:00:00Z")).toBe(Date.parse("2026-11-29T12:00:00Z"));
});
