/**
 * TicketHive S8 — fraud v1 (Phase 1 plan view 9: "fraud v1"; blueprint floor
 * row: "Fraud & abuse controls — velocity limits, per-event purchase caps,
 * device/session fingerprinting"). v1 is deterministic and auditable:
 *
 *  · VELOCITY — no device token may open more than FRAUD_VELOCITY_LIMIT
 *    order sessions inside the window; the (limit+1)-th attempt is refused
 *    (429) and the token lands on the cooldown BLOCKLIST. Every real fan
 *    journey uses one token per device and opens one order — the 10k burst
 *    (one token per fan) passes untouched; only scripted volume trips it.
 *  · BLOCKLIST — a token with a BLOCKED fraud event inside the cooldown is
 *    refused outright (403) on the order path.
 *  · CAPTCHA_ABUSE — three wrong answers on ONE captcha challenge = scripted
 *    guessing: the challenge is invalidated (can no longer be satisfied even
 *    by the right answer) and the attempt is filed.
 *
 * POS is the supervised staff channel (physically paid at the counter) and
 * bypasses the online velocity screen by design — a busy box office is not a
 * bot. The audit trail is append-only in fraud_events; the metrics endpoint
 * derives everything from it plus the orders table (zero completions from
 * blocked tokens is asserted, not assumed).
 *
 * v2 (delivered in the GA lane, 2026-11-22 — the named scope of MVP-cut
 * register §5.4): device fingerprinting, chargeback-signal scoring,
 * per-event heuristics, review queue — below.
 */
import { randomBytes } from "node:crypto";
import { db, now } from "./db";

export const FRAUD_VELOCITY_LIMIT = 3;
export const FRAUD_VELOCITY_WINDOW_MS = 60_000;
export const FRAUD_BLOCK_COOLDOWN_MS = 300_000;
export const CAPTCHA_MAX_ATTEMPTS = 3;

export type FraudScreen =
  | { ok: true }
  | { ok: false; reason: "BLOCKED" | "VELOCITY"; detail: string };

export function tokenBlocked(token: string): boolean {
  const row = db
    .query("SELECT COUNT(*) AS c FROM fraud_events WHERE device_token = ? AND action = 'BLOCKED' AND created_at > ?")
    .get(token, new Date(Date.now() - FRAUD_BLOCK_COOLDOWN_MS).toISOString()) as { c: number };
  return row.c > 0;
}

/** Screen one order-creation attempt (the unsupervised online channel). */
export function checkOrderVelocity(token: string): FraudScreen {
  if (tokenBlocked(token)) {
    return { ok: false, reason: "BLOCKED", detail: `device token '${token}' is on the fraud blocklist (cooldown ${FRAUD_BLOCK_COOLDOWN_MS / 1000}s)` };
  }
  const recent = (db
    .query("SELECT COUNT(*) AS c FROM orders WHERE device_token = ? AND created_at > ?")
    .get(token, new Date(Date.now() - FRAUD_VELOCITY_WINDOW_MS).toISOString()) as { c: number }).c;
  if (recent >= FRAUD_VELOCITY_LIMIT) {
    db.run("INSERT INTO fraud_events (kind, device_token, detail, action, created_at) VALUES (?,?,?,?,?)", [
      "VELOCITY",
      token,
      `token opened ${recent} order sessions inside ${FRAUD_VELOCITY_WINDOW_MS / 1000}s (limit ${FRAUD_VELOCITY_LIMIT}) — scripted volume; token blocklisted for the cooldown`,
      "BLOCKED",
      now(),
    ]);
    return { ok: false, reason: "VELOCITY", detail: `velocity limit: ${FRAUD_VELOCITY_LIMIT} order sessions per ${FRAUD_VELOCITY_WINDOW_MS / 1000}s per device — refused and blocklisted` };
  }
  return { ok: true };
}

/** Count one captcha attempt; invalidate the challenge after
 * CAPTCHA_MAX_ATTEMPTS wrong answers (scripted guessing). Returns true when
 * the challenge is still usable. */
export function recordCaptchaAttempt(captchaId: string, token: string, passed: boolean): boolean {
  db.run("UPDATE captcha SET attempts = attempts + 1 WHERE id = ?", [captchaId]);
  const row = db.query("SELECT attempts, used FROM captcha WHERE id = ?").get(captchaId) as { attempts: number; used: number } | undefined;
  if (!row) return false;
  if (!passed && row.attempts >= CAPTCHA_MAX_ATTEMPTS && !row.used) {
    db.run("UPDATE captcha SET used = 1 WHERE id = ?", [captchaId]);
    db.run("INSERT INTO fraud_events (kind, device_token, detail, action, created_at) VALUES (?,?,?,?,?)", [
      "CAPTCHA_ABUSE",
      token,
      `${row.attempts} wrong answers on captcha ${captchaId} from token '${token}' — scripted guessing; challenge invalidated`,
      "FLAGGED",
      now(),
    ]);
    return false;
  }
  return !row.used;
}

/** The S8 evidence payload — derived, nothing caller-supplied. */
export function fraudMetrics() {
  const events = db.query("SELECT kind, action, COUNT(*) AS c FROM fraud_events GROUP BY kind, action").all() as { kind: string; action: string; c: number }[];
  const blockedTokens = [...new Set((db.query("SELECT DISTINCT device_token FROM fraud_events WHERE action = 'BLOCKED'").all() as { device_token: string }[]).map((r) => r.device_token))];
  // the bot-blocked proof: no token that was ever BLOCKED has a completed (paid) order
  const paidFromBlocked = blockedTokens.length
    ? (db
        .query(`SELECT COUNT(*) AS c FROM orders WHERE state = 'PAID_ISSUED' AND device_token IN (${blockedTokens.map(() => "?").join(",")})`)
        .get(...blockedTokens) as { c: number }).c
    : 0;
  const invalidated = (db.query("SELECT COUNT(*) AS c FROM captcha WHERE used = 1 AND attempts >= ?").get(CAPTCHA_MAX_ATTEMPTS) as { c: number }).c;
  const recent = db.query("SELECT id, kind, device_token, detail, action, created_at FROM fraud_events ORDER BY id DESC LIMIT 12").all() as any[];
  return {
    rules: {
      velocity: { limit: FRAUD_VELOCITY_LIMIT, window_ms: FRAUD_VELOCITY_WINDOW_MS },
      blocklist_cooldown_ms: FRAUD_BLOCK_COOLDOWN_MS,
      captcha_max_attempts: CAPTCHA_MAX_ATTEMPTS,
      supervised_channel: "POS (staff, physically paid) bypasses the online velocity screen",
    },
    events: { by_kind: Object.fromEntries(events.map((e) => [`${e.kind}:${e.action}`, e.c])), total: events.reduce((a, e) => a + e.c, 0) },
    blocklist: { tokens: blockedTokens.length, currently_blocked: blockedTokens.filter((t) => tokenBlocked(t)).length },
    captcha: { invalidated_by_abuse: invalidated },
    bot_blocked: {
      blocked_tokens: blockedTokens.length,
      paid_orders_from_blocked_tokens: paidFromBlocked, // must be 0 — bots never complete
      verdict: blockedTokens.length > 0 && paidFromBlocked === 0 ? "BOTS BLOCKED" : blockedTokens.length === 0 ? "NO ATTACKS OBSERVED" : "LEAK — INVESTIGATE",
    },
    recent,
  };
}

/* =================== fraud v2 (GA lane, 2026-11-22) =======================
 * The named v2 scope (MVP-cut register §5.4): device fingerprinting,
 * chargeback-signal scoring, per-event heuristics, and the review queue.
 * Same discipline as v1 — deterministic, auditable, no black boxes: every
 * score point is a NAMED signal with a fixed weight, filed in fraud_events
 * and the review queue. Weak composite evidence REVIEWS (the order stands,
 * a human decides); only strong composite evidence BLOCKS. */

export const PER_EVENT_ORDER_CAP = 4;
export const FP_FLAG_SCORE = 40;
export const FP_BLOCK_SCORE = 90;
const FP_WINDOW_MS = 24 * 3_600_000;
const CHARGEBACK_WINDOW_MS = 30 * 86_400_000;
const CHARGEBACK_SCORE_CAP = 60;

export type FraudScreenV2 =
  | { ok: true; score: number; flagged: boolean; signals: string[] }
  | { ok: false; reason: "BLOCKED" | "VELOCITY" | "PER_EVENT_CAP" | "FINGERPRINT"; detail: string };

/** Register a (token, fingerprint) sighting — first sight stamps first_seen. */
export function recordFingerprint(token: string, fingerprint: string): void {
  const ts = now();
  db.run("INSERT INTO device_fingerprints (device_token, fingerprint, first_seen, last_seen) VALUES (?,?,?,?) ON CONFLICT(device_token, fingerprint) DO UPDATE SET last_seen = excluded.last_seen", [token, fingerprint, ts, ts]);
}

/** Score a device family — each contribution is a named, weighted signal. */
export function fingerprintScore(token: string, fingerprint: string | null): { score: number; signals: string[] } {
  const signals: string[] = [];
  let score = 0;
  const since = new Date(Date.now() - FP_WINDOW_MS).toISOString();
  if (fingerprint) {
    recordFingerprint(token, fingerprint);
    // (a) token hopping: one token rotating across ≥3 fingerprints in 24h
    const fps = (db.query("SELECT COUNT(DISTINCT fingerprint) AS c FROM device_fingerprints WHERE device_token = ? AND last_seen > ?").get(token, since) as { c: number }).c;
    if (fps >= 3) {
      score += 40;
      signals.push(`token_hopping:${fps} fingerprints in 24h (+40)`);
    }
    // (b) farm sharing: ≥6 distinct tokens on ONE fingerprint in 24h
    const tokens = (db.query("SELECT COUNT(DISTINCT device_token) AS c FROM device_fingerprints WHERE fingerprint = ? AND last_seen > ?").get(fingerprint, since) as { c: number }).c;
    if (tokens >= 6) {
      score += 45;
      signals.push(`farm_sharing:${tokens} tokens on fingerprint in 24h (+45)`);
    }
    // (c) linked blocklist: the fingerprint is already carrying BLOCKED tokens
    const linked = (db.query(
      "SELECT COUNT(DISTINCT f.device_token) AS c FROM device_fingerprints f JOIN fraud_events e ON e.device_token = f.device_token WHERE f.fingerprint = ? AND e.action = 'BLOCKED'",
    ).get(fingerprint) as { c: number }).c;
    if (linked > 0) {
      score += 25;
      signals.push(`linked_blocklist:${linked} blocked token(s) share this fingerprint (+25)`);
    }
  }
  // (d) chargeback signals on the token/family in 30d (capped)
  const sinceCb = new Date(Date.now() - CHARGEBACK_WINDOW_MS).toISOString();
  const cbRow = db.query("SELECT COUNT(*) AS c FROM chargeback_signals WHERE created_at > ? AND (device_token = ? OR fingerprint = ?)").get(sinceCb, token, fingerprint ?? "") as { c: number };
  const cbs = cbRow.c;
  if (cbs > 0) {
    const pts = Math.min(30 * cbs, CHARGEBACK_SCORE_CAP);
    score += pts;
    signals.push(`chargeback_signals:${cbs} in 30d (+${pts})`);
  }
  return { score, signals };
}

/** The v2 order screen — v1 checks first, then per-event heuristics, then
 * the fingerprint score. Blocking needs ≥ FP_BLOCK_SCORE; ≥ FP_FLAG_SCORE
 * flags the order for the review queue WITHOUT touching the fan. */
export function checkOrderFraud(token: string, fingerprint: string | null, eventId: string): FraudScreenV2 {
  const v1 = checkOrderVelocity(token);
  if (!v1.ok) return { ok: false, reason: v1.reason, detail: v1.detail };
  // per-event purchase cap: one device, one event, PER_EVENT_ORDER_CAP orders
  const onEvent = (db.query("SELECT COUNT(*) AS c FROM orders WHERE device_token = ? AND event_id = ?").get(token, eventId) as { c: number }).c;
  if (onEvent >= PER_EVENT_ORDER_CAP) {
    db.run("INSERT INTO fraud_events (kind, device_token, detail, action, created_at) VALUES (?,?,?,?,?)", [
      "PER_EVENT_CAP",
      token,
      `token opened ${onEvent} orders on one event (cap ${PER_EVENT_ORDER_CAP}) — resale-scale hoarding; token blocklisted for the cooldown`,
      "BLOCKED",
      now(),
    ]);
    return { ok: false, reason: "PER_EVENT_CAP", detail: `per-event purchase cap: ${PER_EVENT_ORDER_CAP} orders per device per event — refused and blocklisted` };
  }
  const { score, signals } = fingerprintScore(token, fingerprint);
  if (score >= FP_BLOCK_SCORE) {
    db.run("INSERT INTO fraud_events (kind, device_token, detail, action, created_at) VALUES (?,?,?,?,?)", [
      "FINGERPRINT",
      token,
      `device-family score ${score} (≥${FP_BLOCK_SCORE}): ${signals.join("; ")}`,
      "BLOCKED",
      now(),
    ]);
    return { ok: false, reason: "FINGERPRINT", detail: `device-family risk score ${score} — composite fraud signals (block threshold ${FP_BLOCK_SCORE})` };
  }
  return { ok: true, score, flagged: score >= FP_FLAG_SCORE, signals };
}

/** Enqueue a flagged order for human review (the "ML review queue" is a
 * deterministic queue — scored, explainable, humanly decided). */
export function enqueueReview(orderId: string, token: string, fingerprint: string | null, score: number, signals: string[]): string {
  const id = `frq_${randomBytes(6).toString("hex")}`;
  db.run("INSERT INTO fraud_review_queue (id, order_id, device_token, fingerprint, score, signals_json, status, created_at) VALUES (?,?,?,?,?,?,'PENDING',?)", [
    id, orderId, token, fingerprint, score, JSON.stringify(signals), now(),
  ]);
  db.run("INSERT INTO fraud_events (kind, device_token, detail, action, created_at) VALUES (?,?,?,?,?)", [
    "REVIEW_QUEUED",
    token,
    `order ${orderId} flagged at score ${score} — ${signals.join("; ")}; queued for review`,
    "FLAGGED",
    now(),
  ]);
  return id;
}

/** Resolve a review — APPROVED (the order stands, the signal is noted) or
 * REJECTED (filed; the MONEY reversal runs through the standing admin
 * refund path, which revokes rights — S5/S7-proven, never bypassed here). */
export function resolveReview(reviewId: string, action: "APPROVED" | "REJECTED", reviewer: { id: string; name: string }): { ok: boolean; error?: string } {
  const row = db.query("SELECT * FROM fraud_review_queue WHERE id = ?").get(reviewId) as { status: string; device_token: string; order_id: string | null } | undefined;
  if (!row) return { ok: false, error: "NOT_FOUND" };
  if (row.status !== "PENDING") return { ok: false, error: "ALREADY_RESOLVED" };
  db.run("UPDATE fraud_review_queue SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?", [action, reviewer.name, now(), reviewId]);
  if (action === "REJECTED") {
    db.run("INSERT INTO fraud_events (kind, device_token, detail, action, created_at) VALUES (?,?,?,?,?)", [
      "REVIEW_REJECTED",
      row.device_token,
      `review ${reviewId} REJECTED by ${reviewer.name} — order ${row.order_id ?? "?"} confirmed fraudulent; reversal runs through the admin refund path (rights revoked)`,
      "FLAGGED",
      now(),
    ]);
  }
  return { ok: true };
}

/** Chargeback signal — filed by the refund core: every refund (manual,
 * external PSP-side, late-money reversal) raises the device family's risk. */
export function recordChargebackSignal(orderId: string, token: string, fingerprint: string | null, amountMinor: number, source: "EXTERNAL_REFUND" | "LATE_MONEY_REVERSAL" | "MANUAL_REFUND", detail: string): void {
  db.run("INSERT INTO chargeback_signals (device_token, fingerprint, order_id, amount_minor, source, detail, created_at) VALUES (?,?,?,?,?,?,?)", [
    token, fingerprint, orderId, amountMinor, source, detail, now(),
  ]);
}

/** The review queue view (admin). */
export function fraudQueue() {
  const pending = db.query("SELECT q.*, o.state AS order_state FROM fraud_review_queue q LEFT JOIN orders o ON o.id = q.order_id WHERE q.status = 'PENDING' ORDER BY q.created_at DESC").all() as any[];
  const resolved = db.query("SELECT * FROM fraud_review_queue WHERE status != 'PENDING' ORDER BY reviewed_at DESC LIMIT 12").all() as any[];
  return {
    pending: pending.map((r) => ({ ...r, signals: JSON.parse(r.signals_json) })),
    resolved,
    stats: {
      pending: pending.length,
      approved: (db.query("SELECT COUNT(*) AS c FROM fraud_review_queue WHERE status = 'APPROVED'").get() as { c: number }).c,
      rejected: (db.query("SELECT COUNT(*) AS c FROM fraud_review_queue WHERE status = 'REJECTED'").get() as { c: number }).c,
    },
  };
}
