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
 * v2 (named, out of scope here): device fingerprinting, chargeback-signal
 * scoring, per-event heuristics, ML review queue.
 */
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
