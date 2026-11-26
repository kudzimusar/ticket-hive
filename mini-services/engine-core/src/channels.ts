/**
 * Conversational channels — WhatsApp Cloud API + USSD (P2-S1, blueprint view
 * 32 / R4 channel order: web/PWA ✓ → box office ✓ → CONVERSATIONAL → native).
 *
 * Clean-room note (R5): the WhatsApp Cloud API message shapes, webhook
 * signature scheme (X-Hub-Signature-256 = HMAC-SHA256 over the raw body with
 * the app secret) and the Meta webhook-verification handshake are PUBLIC
 * documented API contracts, same class as Stripe's webhook scheme in
 * rails.ts — re-implemented from the public contract, zero proprietary
 * assets. The Graph API call payloads the sandbox RECORDS (meta_json.graph)
 * are what production would POST to
 * https://graph.facebook.com/v21.0/<phone_number_id>/messages once the
 * owner-side BSP landing (resource pack H10) swaps the transport.
 *
 * The S4/S5 wall, inherited from the rails discipline:
 *   · inbound webhooks verify over RAW bytes — forged → 401, no side effects
 *   · dedup by provider message id (wamid) via webhook_receipts (rail
 *     'whatsapp') — replays are exactly-once, forever
 *   · the wall counters ride rails_state (rejected_webhooks / deduped_webhooks)
 *
 * ONE order state machine (view 32): every step of a conversation rides
 * order-core.ts — createOrder (fraud v2 screen + waiting room, CHANNEL-BLIND:
 * device tokens carry the phone, so velocity + per-event caps apply to bots
 * on WhatsApp exactly as on web), holdSeats (the SAME captcha gate, solved
 * in-chat), startPayment (same rails, same all-in quote), and capture rides
 * the same signed-webhook path via sandboxPay — the drill P2W1 asserts a
 * conversational order is indistinguishable from a web order in every table.
 *
 * USSD honesty: real gateway sessions are 160-char menus and short-lived;
 * every outbound menu is asserted ≤160 chars at write time (a violation is a
 * thrown error, so the drill catches any regression), the tree stays ≤6 deep,
 * and the visual rotating pass is delivered via a CLAIM CODE claimed on
 * web/PWA (floor row 32 — the low-data bridge). Wrong-number claims are
 * refused (the code is bound to the phone that ordered). Session lifecycle
 * for USSD is the gateway's session id (the sandbox never invents expiry the
 * gateway did not send); WhatsApp sessions persist per phone.
 */
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import type { SQLQueryBindings } from "bun:sqlite";
import { db, now } from "./db";
// task 2-a (Agent C): publication visibility — the conversational browse
// feed is a public consumer (directive §7.2 “channels and downstream feeds”).
import { PUBLIC_EVENT_SQL, publicEventVisible } from "./catalog/publication";
import type { AuthUser } from "./auth";
import { createOrder, holdSeats, startPayment, orderView, admitQueue } from "./order-core";
import { sandboxPay } from "./rails";
import { railsForMarket, fromPriceMinor, formatMinor, quote, type RailId } from "./pricing";
import { displayFor } from "./pass";
import { claimTransfer } from "./accounts";

/* ---------------- sandbox credentials (owner-side landings: H10) ---------------- */

/** Meta app secret (production: the Cloud API dashboard value). */
export const WHATSAPP_APP_SECRET = "wa-app-secret-sandbox-tickethive";
/** Webhook verification token — the GET hub.challenge handshake (Meta onboarding). */
export const WHATSAPP_VERIFY_TOKEN = "tickethive-verify-sandbox";
/** Sandbox business display number + phone-number-id for the recorded Graph calls. */
const WHATSAPP_DISPLAY_NUMBER = "+263 24 242 0000";
const PHONE_NUMBER_ID = "119473625504772";
/** USSD gateway API key (production: the Econet/NetOne gateway contract). */
export const USSD_GATEWAY_KEY = "ussd-sandbox-gateway-key";
/** The sandbox short code (production: Econet/NetOne allocation, owner-side H10). */
export const USSD_SERVICE_CODE = "*848#"; // 8-4-8 spells T-H-V on a keypad

const USSD_MENU_LIMIT = 160; // honest USSD: one page, ≤160 characters
const CLAIM_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // no 0/1/O/I — readable over SMS

/** Public origin for claim links in delivered messages (V6 web-first lane,
 * Step 3, 2026-11-24). Production sets TICKETHIVE_PUBLIC_ORIGIN and the
 * WhatsApp pass-delivery template carries a tappable /?claim=<code> link to
 * the fan wallet landing; unset in the sandbox — the code-only copy is
 * complete without it (the channels console opens the relative landing for
 * demos, and corporate invoices already expose claim_url as a relative
 * path). No invented domains (R7 honesty). */
const CLAIM_LINK_ORIGIN = (process.env.TICKETHIVE_PUBLIC_ORIGIN ?? "").replace(/\/+$/, "") || null;
const claimLink = (code: string) => (CLAIM_LINK_ORIGIN ? `${CLAIM_LINK_ORIGIN}/?claim=${code}` : null);

/* ---------------- wall counters (rails_state, rail='whatsapp') ---------------- */

/** Idempotent counter row so the forged/dedup counters survive restarts. */
export function initChannelState() {
  db.run("INSERT OR IGNORE INTO rails_state (rail, captures, deduped_webhooks, intents, rejected_webhooks) VALUES ('whatsapp',0,0,0,0)");
}
initChannelState();

const bumpWall = (col: "deduped_webhooks" | "rejected_webhooks") =>
  db.run(`UPDATE rails_state SET ${col} = ${col} + 1 WHERE rail = 'whatsapp'`);

/* ---------------- channel fan users (phone → fan account) ---------------- */

/** Auto-provision the fan user a phone maps to (one per channel+phone). The
 * token is random and never handed to anyone — conversational fans never
 * log in with it; web/PWA access happens through CLAIM codes, which bind the
 * order to a real account. */
export function ensureChannelUser(channel: "whatsapp" | "ussd", phone: string): AuthUser {
  const digest = createHmac("sha256", WHATSAPP_APP_SECRET).update(`${channel}:${phone}`).digest("hex").slice(0, 10);
  const id = `u_ch_${channel === "whatsapp" ? "wa" : "us"}_${digest}`;
  const masked = phone.replace(/\d(?=\d{2})/g, "*"); // +263 77• ••• •67 honest label
  db.run(
    "INSERT OR IGNORE INTO users (id, email, name, role, token) VALUES (?,?,?,?,?)",
    [id, `${digest}.${channel}@channels.tickethive.africa`, `${channel === "whatsapp" ? "WhatsApp" : "USSD"} ${masked}`, "fan", randomBytes(24).toString("hex")],
  );
  return db.query("SELECT id, email, name, role FROM users WHERE id = ?").get(id) as AuthUser;
}

/* ---------------- sessions ---------------- */

type Channel = "whatsapp" | "ussd";
type SessionState = "GREET" | "BROWSE" | "EVENT" | "QTY" | "CAPTCHA" | "WAIT_QUEUE" | "HELD" | "PAY_PENDING" | "DONE" | "DEAD";

interface Session {
  id: string;
  channel: Channel;
  phone: string;
  user_id: string;
  state: SessionState;
  event_id: string | null;
  tier_id: string | null;
  qty: number | null;
  order_id: string | null;
  browse_json: string;
  captcha_id: string | null;
  claim_code: string | null;
  created_at: string;
  updated_at: string;
}

interface BrowseCtx {
  events?: string[]; // event ids in the rendered list order
  tiers?: string[]; // tier ids in the rendered list order (only what was SHOWN)
  rails?: RailId[]; // rail ids in the rendered list order
  offset?: number;
  queue_ticket_id?: string;
  captcha_q?: string;
  intent_id?: string;
  rail?: RailId;
  [k: string]: unknown;
}

const browseOf = (s: Session): BrowseCtx => JSON.parse(s.browse_json || "{}") as BrowseCtx;

function setSession(id: string, patch: Record<string, unknown> & { browse?: BrowseCtx }) {
  const { browse, ...rest } = patch;
  const keys = Object.keys(rest);
  if (keys.length) {
    const sets = keys.map((k) => `${k} = ?`).join(", ");
    db.run(`UPDATE channel_sessions SET ${sets}, updated_at = ? WHERE id = ?`, [...keys.map((k) => (rest as Record<string, unknown>)[k]), now(), id] as SQLQueryBindings[]);
  }
  if (browse) db.run("UPDATE channel_sessions SET browse_json = ?, updated_at = ? WHERE id = ?", [JSON.stringify(browse), now(), id]);
  if (!keys.length && !browse) db.run("UPDATE channel_sessions SET updated_at = ? WHERE id = ?", [now(), id]);
}

function loadSession(id: string): Session | undefined {
  return db.query("SELECT * FROM channel_sessions WHERE id = ?").get(id) as Session | undefined;
}

function newSession(channel: Channel, phone: string, id?: string): Session {
  const sid = id ?? `chs_${randomBytes(8).toString("hex")}`;
  const user = ensureChannelUser(channel, phone);
  db.run(
    "INSERT INTO channel_sessions (id, channel, phone, user_id, state, browse_json, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
    [sid, channel, phone, user.id, "GREET", "{}", now(), now()],
  );
  return loadSession(sid)!;
}

/** Resolve the session for a turn. USSD: the gateway's session id IS the
 * lifecycle (authoritative; we never invent expiry). WhatsApp: the latest
 * session for the phone (the 24h customer-service window, persisted). */
function sessionFor(channel: Channel, phone: string, sessionId?: string): Session {
  if (sessionId) {
    const byId = loadSession(sessionId);
    if (byId) return byId;
    return newSession(channel, phone, sessionId);
  }
  const existing = db.query("SELECT * FROM channel_sessions WHERE channel = ? AND phone = ? ORDER BY created_at DESC LIMIT 1").get(channel, phone) as Session | undefined;
  return existing ?? newSession(channel, phone);
}

/* ---------------- transcript (every line, inbound + outbound) ---------------- */

function record(session: Session, direction: "inbound" | "outbound", text: string, opts: { kind?: string; template?: string; meta?: unknown } = {}) {
  db.run(
    "INSERT INTO channel_messages (session_id, channel, phone, direction, kind, template, text, meta_json, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
    [session.id, session.channel, session.phone, direction, opts.kind ?? "text", opts.template ?? null, text, opts.meta ? JSON.stringify(opts.meta) : null, now()],
  );
}

/** Outbound WhatsApp: free-form session replies within the 24h window, and
 * the recorded Graph call production would make. Business-initiated messages
 * (pass delivery after a quiet period) ride the TEMPLATE form — recorded
 * with name + parameters, exactly what the BSP template registry holds. */
function whatsappOut(session: Session, text: string, opts: { template?: string; params?: string[] } = {}) {
  const graphBody = opts.template
    ? {
        messaging_product: "whatsapp",
        to: session.phone,
        type: "template",
        template: {
          name: opts.template,
          language: { code: "en" },
          components: [{ type: "body", parameters: (opts.params ?? []).map((t) => ({ type: "text", text: t })) }],
        },
      }
    : { messaging_product: "whatsapp", to: session.phone, type: "text", text: { body: text, preview_url: false } };
  record(session, "outbound", text, {
    kind: opts.template ? "template" : "text",
    template: opts.template ?? undefined,
    meta: {
      transport: "recorded", // the H10 BSP landing swaps this for the live Graph call
      graph: { endpoint: `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, method: "POST", body: graphBody, display_number: WHATSAPP_DISPLAY_NUMBER },
    },
  });
}

/** Outbound USSD: ONE page, hard 160-char limit — a longer menu is a BUG
 * (thrown, never silently truncated): the drill proves every menu the tree
 * renders fits a real gateway page. */
function ussdOut(session: Session, text: string, opts: { end?: boolean } = {}) {
  if (text.length > USSD_MENU_LIMIT) {
    throw new Error(`USSD menu exceeds ${USSD_MENU_LIMIT} chars (${text.length}): ${text}`);
  }
  record(session, "outbound", text, { kind: "menu", meta: { resp_type: opts.end ? "end" : "continue", service_code: USSD_SERVICE_CODE, chars: text.length } });
}

/* ---------------- rendering helpers (channel-aware, honest limits) ---------------- */

const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const lastDigits = (phone: string) => phone.replace(/\D/g, "").slice(-9);

/** Top of the live catalog (public discovery truth — task 2-a: only
 * explicitly published, non-DRILL events; PUBLIC_EVENT_SQL is the same
 * canonical predicate every other public consumer uses). */
function topEvents(limit: number) {
  return db.query(`SELECT * FROM events WHERE ${PUBLIC_EVENT_SQL} ORDER BY starts_at LIMIT ?`).all(limit) as any[];
}

function cheapestMinor(eventId: string): number | null {
  const t = db.query("SELECT price_minor FROM tiers WHERE event_id = ? ORDER BY price_minor LIMIT 1").get(eventId) as { price_minor: number } | undefined;
  return t?.price_minor ?? null;
}

function browseMenu(channel: Channel, offset: number): { text: string; ctx: BrowseCtx } {
  const events = topEvents(20);
  const perPage = channel === "ussd" ? 4 : 5;
  const page = events.slice(offset, offset + perPage);
  const ctx: BrowseCtx = { events: page.map((e) => e.id), offset };
  if (channel === "ussd") {
    const lines = page.map((e, i) => `${i + 1}.${short(e.title, 15)} ${short(e.city, 4)} ${fmtDate(e.starts_at)}`);
    const more = offset + perPage < events.length ? "\n9.More" : "";
    return { text: `TicketHive live:\n${lines.join("\n")}${more}\nReply no.`, ctx };
  }
  const lines = page.map((e, i) => {
    const price = cheapestMinor(e.id);
    const allIn = price != null ? formatMinor(fromPriceMinor(e.market, price).total, e.currency) : "sold out";
    return `${i + 1}. ${e.title} — ${e.city}, ${fmtDate(e.starts_at)} · all-in from ${allIn}`;
  });
  return {
    text: `Live right now (all-in prices — nothing added at checkout):\n${lines.join("\n")}\nReply with a number${offset + perPage < events.length ? ", or MORE for the next page" : ""}.`,
    ctx,
  };
}

function eventMenu(channel: Channel, event: any): { text: string; ctx: BrowseCtx } {
  const tiers = (db.query("SELECT * FROM tiers WHERE event_id = ? ORDER BY price_minor").all(event.id) as any[]).filter((t) => t.remaining > 0);
  if (!tiers.length) return { text: `Sorry — ${event.title} has nothing available right now. Reply MENU to browse again.`, ctx: {} };
  const shown = tiers.slice(0, channel === "ussd" ? 4 : 6);
  const ctx: BrowseCtx = { tiers: shown.map((t) => t.id) };
  if (channel === "ussd") {
    const lines = shown.map((t, i) => `${i + 1}.${short(t.name, 9)} ${formatMinor(t.price_minor, event.currency).replace(".00", "")}`);
    return { text: `${short(event.title, 13)} ${fmtDate(event.starts_at)}\n${lines.join("\n")}\nReply no.`, ctx };
  }
  const lines = shown.map((t, i) => `${i + 1}. ${t.name} — all-in from ${formatMinor(fromPriceMinor(event.market, t.price_minor).total, event.currency)} per ticket`);
  return {
    text: `${event.title}\n📍 ${event.venue}, ${event.city} — ${fmtDate(event.starts_at)}\n${lines.join("\n")}\nReply with a number to choose.`,
    ctx,
  };
}

function railsMenu(channel: Channel, market: string): { text: string; ctx: BrowseCtx } {
  const rails = railsForMarket(market as "ZW" | "ZA");
  const ctx: BrowseCtx = { rails: rails.map((r) => r.id) };
  if (channel === "ussd") {
    const lines = rails.map((r, i) => `${i + 1}.${short(r.method, 10)}`);
    return { text: `Pay how?\n${lines.join("\n")}\nReply no.`, ctx };
  }
  return { text: `How would you like to pay?\n${rails.map((r, i) => `${i + 1}. ${r.label}`).join("\n")}\nReply with a number — nothing is charged until you confirm.`, ctx };
}

/** Last outbound line for a session (the USSD gateway response and the WA
 * webhook replies both mirror the transcript's newest line). */
function lastOutbound(sessionId: string): string {
  const row = db.query("SELECT text FROM channel_messages WHERE session_id = ? AND direction = 'outbound' ORDER BY id DESC LIMIT 1").get(sessionId) as { text: string } | undefined;
  return row?.text ?? "";
}

/* ---------------- claim codes (floor row 32 — the low-data bridge) ---------------- */

function mintClaim(session: Session, orderId: string): string {
  for (let attempt = 0; attempt < 6; attempt++) {
    let code = "";
    const bytes = randomBytes(8);
    for (let i = 0; i < 8; i++) code += CLAIM_ALPHABET[bytes[i] % CLAIM_ALPHABET.length];
    const res = db.run(
      "INSERT INTO pass_claims (code, order_id, channel, phone, state, created_at) VALUES (?,?,?,?, 'OPEN', ?)",
      [code, orderId, session.channel, session.phone, now()],
    );
    if (res.changes > 0) {
      setSession(session.id, { claim_code: code });
      return code;
    }
  }
  throw new Error("claim code space exhausted");
}

/* ---------------- payment capture on the conversational surface ----------------
 *
 * The fan's "PAY" reply is the sandbox phone-side approval — the same role
 * the web sandbox PSP button plays: it rides sandboxPay → SIGNED WEBHOOK →
 * handleWebhookInternal (the rails wall). No conversational money path. */

function fireApproval(intent: { id: string; provider_txn_id: string; order_id: string; rail: RailId }, outcome: "approve" | "delayed"): void {
  sandboxPay(intent.rail, intent, outcome);
  admitQueue(); // same event-driven refill the web capture path performs
}

/** Delivery poller: a session in PAY_PENDING gets its pass message the moment
 * the signed webhook lands (approve is synchronous in sandbox; 'delayed'
 * EcoCash confirmations arrive seconds later). Mirrors production: BSP
 * webhook captures → adapter sends the template. In-memory by design — a
 * restart mid-'delayed' loses only the poller (the capture itself is durable
 * in the ledger); the next inbound re-arms. */
function armDeliveryPoll(sessionId: string) {
  let tries = 0;
  const timer = setInterval(() => {
    tries++;
    const s = loadSession(sessionId);
    if (!s || !s.order_id || s.state !== "PAY_PENDING") return clearInterval(timer);
    const order = orderView(s.order_id);
    if (!order) return clearInterval(timer);
    if (order.state === "PAID_ISSUED") {
      clearInterval(timer);
      deliverPasses(loadSession(sessionId)!);
    } else if (order.state === "EXPIRED" || order.state === "REVERSED") {
      clearInterval(timer);
      const dead = loadSession(sessionId)!;
      setSession(dead.id, { state: "DEAD" });
      if (dead.channel === "whatsapp") {
        const text = `Your payment window closed before the money landed — the hold released the seats and any late money auto-refunds (order ${s.order_id} is ${order.state}). Reply MENU to start again.`;
        whatsappOut(dead, text, { template: "order_expired", params: [s.order_id, order.state] });
      } else {
        ussdOut(dead, `Payment window closed. Seats released. Late money auto-refunds.`, { end: true });
      }
    } else if (tries > 150) {
      clearInterval(timer); // ~2.5 min of polling, then quiet (next inbound re-arms)
    }
  }, 1000);
}

/** Pass delivery in-conversation: the rotating code is VISUAL and expires in
 * 30s by design — the durable handle is the CLAIM CODE, bound to this phone,
 * redeemed on web/PWA where the rotating pass renders live. */
function deliverPasses(session: Session) {
  const order = orderView(session.order_id!);
  if (!order || order.state !== "PAID_ISSUED") return;
  const code = session.claim_code ?? mintClaim(session, order.order_id);
  setSession(session.id, { state: "DONE" });
  if (session.channel === "whatsapp") {
    // V6 web-first lane: the fan path is the claim link (/?claim=<code>)
    // when a public origin is configured; the copy stays complete without it
    const link = claimLink(code);
    const text = `✅ Paid — ${order.qty} ticket${(order.qty ?? 1) > 1 ? "s" : ""} for ${order.event.title} are yours.\n🎫 Claim code: ${code}${link ? `\n🔗 ${link}` : ""}\nOpen the TicketHive app or website → Claim, and enter the code with your number ${session.phone} to see your rotating pass. Codes go stale in 30 seconds on purpose — screenshots can't be scalped.\nSee you at ${order.event.venue}!`;
    whatsappOut(session, text, { template: "pass_delivery", params: [order.event.title, String(order.qty), code, session.phone] });
  } else {
    // USSD cannot render a rotating visual: the session ENDS with the claim
    // code and an "SMS" rides the transcript as the durable copy.
    ussdOut(session, `Paid! Claim code:\n${code}\nEnter it in the TicketHive app or website, Claim, with your number to see your pass.`, { end: true });
    record(session, "outbound",
      `TicketHive: your ${order.event.title} pass is ready. Claim code ${code} — open the TicketHive app or website, Claim, enter the code with your number ${session.phone}.`,
      { kind: "system", meta: { sms: true } });
  }
}

/* ---------------- the ONE conversational state machine ---------------- */

const num = (t: string): number | null => {
  const m = /^\s*(\d+)\s*$/.exec(t.trim());
  return m ? Number(m[1]) : null;
};
const wants = (t: string, ...words: string[]) => words.some((w) => t.toLowerCase().startsWith(w));

function mintCaptcha(): { id: string; question: string } {
  const a = 2 + Math.floor(Math.random() * 9);
  const b = 1 + Math.floor(Math.random() * 9);
  const id = randomUUID();
  db.run("INSERT INTO captcha (id, answer, used, created_at) VALUES (?,?,0,?)", [id, String(a + b), now()]);
  return { id, question: `${a} + ${b} = ?` };
}

/** Re-sync a session against its order truth (TTL reclaim, late capture):
 * the conversation must never claim a state the order no longer holds. */
function reconcileSession(s: Session): Session {
  if (!s.order_id) return s;
  const order = orderView(s.order_id);
  if (!order) return s;
  if ((s.state === "CAPTCHA" || s.state === "WAIT_QUEUE") && (order.state === "EXPIRED" || order.state === "REVERSED")) {
    setSession(s.id, { state: "DEAD" });
    return loadSession(s.id)!;
  }
  if (s.state === "HELD" && order.state === "PAYMENT_PENDING") {
    setSession(s.id, { state: "PAY_PENDING" });
    return loadSession(s.id)!;
  }
  if (s.state === "HELD" && (order.state === "EXPIRED" || order.state === "REVERSED")) {
    setSession(s.id, { state: "DEAD" });
    return loadSession(s.id)!;
  }
  return s;
}

/** Core turn: one inbound line → outbound lines. Both transports call this;
 * only the RENDERING differs (WhatsApp free-form + templates, USSD 160-char
 * menus). Every order mutation rides order-core.ts. */
export function converse(channel: Channel, phone: string, inbound: string, opts: { sessionId?: string } = {}): { session_id: string; replies: string[]; end: boolean } {
  const session = reconcileSession(sessionFor(channel, phone, opts.sessionId));
  record(session, "inbound", inbound);
  const ctx = browseOf(session);
  const out: string[] = [];
  const say = (text: string, extra: { template?: string; params?: string[]; end?: boolean } = {}) => {
    out.push(text);
    if (channel === "whatsapp") whatsappOut(session, text, extra);
    else ussdOut(session, text, { end: extra.end });
  };
  const event = session.event_id ? (db.query("SELECT * FROM events WHERE id = ?").get(session.event_id) as any) : null;
  const text = inbound.trim();
  const lower = text.toLowerCase();
  let end = false;

  // global commands
  // deep link first (production pattern: wa.me links and posters say "send
  // BUY <event> to +263 …") — it jumps straight past browse to the event's
  // tier menu. task 2-a: publication visibility now gates this path too —
  // hidden DRILL fixtures used to be reachable ONLY here; with DRILL backfilled
  // to UNPUBLISHED the deep link serves the same public discovery truth as
  // browse (directive §7.2), and ordering is refused downstream regardless.
  const deep = /^buy\s+([\w-]+)\s*$/i.exec(text);
  if (deep) {
    const ev = db.query("SELECT * FROM events WHERE slug = ?").get(deep[1]) as any;
    if (!ev || !publicEventVisible(ev)) {
      say(`I couldn't find an event called "${deep[1]}" — reply MENU to browse what's live.`);
      return { session_id: session.id, replies: out, end: false };
    }
    const evMenu = eventMenu(channel, ev);
    if (evMenu.ctx.tiers) {
      setSession(session.id, { state: "EVENT", event_id: ev.id, browse: evMenu.ctx });
    } else {
      setSession(session.id, { state: "BROWSE", event_id: null, browse: { offset: 0 } });
    }
    say(evMenu.text);
    return { session_id: session.id, replies: out, end: false };
  }
  if (wants(lower, "menu", "hi", "hello", "start")) {
    const menu = browseMenu(channel, 0);
    setSession(session.id, { state: "BROWSE", event_id: null, tier_id: null, qty: null, order_id: null, captcha_id: null, claim_code: null, browse: menu.ctx });
    const greeting = channel === "whatsapp"
      ? `🐝 Welcome to TicketHive — live tickets for Harare, Bulawayo, Joburg & Cape Town. All-in prices up front, rotating passes that can't be scalped.\n${menu.text}`
      : menu.text; // USSD: the header IS the menu — 160 chars is a hard wall
    say(greeting);
    return { session_id: session.id, replies: out, end: false };
  }
  if (wants(lower, "cancel", "stop")) {
    setSession(session.id, { state: "DEAD" });
    say("Okay — nothing more will be sent. Any live hold releases itself at its natural expiry; nothing was charged unless you confirmed PAY. Reply MENU anytime.", { end: true });
    return { session_id: session.id, replies: out, end: true };
  }

  switch (session.state) {
    case "GREET":
    case "BROWSE":
    case "DEAD": {
      const menu = browseMenu(channel, ctx.offset ?? 0);
      if (wants(lower, "more") || num(text) === 9) {
        const next = browseMenu(channel, (ctx.offset ?? 0) + (channel === "ussd" ? 4 : 5));
        setSession(session.id, { state: "BROWSE", browse: next.ctx });
        say(next.text);
        break;
      }
      const n = num(text);
      const eventId = n ? (ctx.events ?? [])[n - 1] : undefined;
      if (!eventId) {
        setSession(session.id, { state: "BROWSE", browse: menu.ctx });
        say(menu.text);
        break;
      }
      const ev = db.query("SELECT * FROM events WHERE id = ?").get(eventId) as any;
      const evMenu = eventMenu(channel, ev);
      if (!evMenu.ctx.tiers) {
        setSession(session.id, { state: "BROWSE", browse: menu.ctx });
        say(evMenu.text);
        break;
      }
      setSession(session.id, { state: "EVENT", event_id: eventId, browse: evMenu.ctx });
      say(evMenu.text);
      break;
    }
    case "EVENT": {
      const n = num(text);
      const tierId = n ? (ctx.tiers ?? [])[n - 1] : undefined;
      if (!tierId) {
        const evMenu = eventMenu(channel, event);
        say(evMenu.ctx.tiers ? evMenu.text : evMenu.text);
        break;
      }
      const tier = db.query("SELECT * FROM tiers WHERE id = ?").get(tierId) as any;
      const limit = Math.min(4, tier.per_order_limit);
      setSession(session.id, { state: "QTY", tier_id: tierId });
      say(channel === "ussd"
        ? `Max ${limit} per order.\nHow many? (1-${limit})`
        : `How many tickets? (up to ${limit} per order — the same anti-hoarding cap as the web app)`);
      break;
    }
    case "QTY": {
      const n = num(text);
      const tier = db.query("SELECT * FROM tiers WHERE id = ?").get(session.tier_id!) as any;
      const limit = Math.min(4, tier.per_order_limit);
      if (!n || n < 1 || n > limit) {
        say(channel === "ussd" ? `Reply 1-${limit}.` : `Reply with a number 1–${limit} (per-order cap).`);
        break;
      }
      // ONE order state machine (view 32): the exact web order path — the
      // fraud screen is channel-blind on the phone device token.
      const result = createOrder(
        { id: session.user_id, email: "", name: "", role: "fan" } as AuthUser,
        { slug: event.slug, tier_id: session.tier_id!, qty: n, device_token: `${channel}:${phone}` },
      );
      if (!result.ok) {
        const honest: Record<string, string> = {
          FRAUD_BLOCKED: "We can't take this order — the fraud screen blocked this number. If that's wrong, reply MENU or buy on the web app.",
          FRAUD_VELOCITY: "Slow down — too many orders from this number in a short window. Reply MENU in a minute.",
          FRAUD_PER_EVENT_CAP: "You've reached the per-event purchase cap for this number (same cap as the web app — no hoarding).",
          FRAUD_FINGERPRINT: "This order was flagged for review before payment — a human will look at it. Nothing was charged.",
        };
        setSession(session.id, { state: "DEAD" });
        say(honest[result.code] ?? `Order failed: ${result.message}`, { end: true });
        break;
      }
      if (result.queued) {
        // waiting room — the honest Smart Queue, same as web
        setSession(session.id, {
          state: "WAIT_QUEUE",
          qty: n,
          order_id: result.order_id,
          browse: { ...ctx, queue_ticket_id: result.queue_ticket_id },
        });
        say(channel === "ussd"
          ? `High demand. #${result.position} in line. Reply S to check.`
          : `This one's moving fast — you're in the virtual waiting room at position ${result.position} (entry is randomized on purpose — bots can't queue-jump). Reply STATUS to check your place.`);
        break;
      }
      const cap = mintCaptcha();
      setSession(session.id, {
        state: "CAPTCHA",
        qty: n,
        order_id: (result.order as { order_id: string }).order_id,
        captcha_id: cap.id,
        browse: { ...ctx, captcha_q: cap.question },
      });
      say(channel === "ussd"
        ? `Bot check: ${cap.question}\nReply the answer.`
        : `Quick human check (the same one the web app uses): ${cap.question}\nReply with just the answer and I'll reserve your seats — held for 8 minutes.`);
      break;
    }
    case "WAIT_QUEUE": {
      const t = db.query("SELECT * FROM queue_tickets WHERE id = ?").get(ctx.queue_ticket_id ?? "") as any;
      if (!t) {
        setSession(session.id, { state: "DEAD" });
        say("Your queue ticket is gone — reply MENU to start fresh.", { end: true });
        break;
      }
      if (t.state === "ADMITTED") {
        const cap = mintCaptcha();
        setSession(session.id, { state: "CAPTCHA", captcha_id: cap.id, browse: { ...ctx, captcha_q: cap.question } });
        say(channel === "ussd"
          ? `You're in! Bot check:\n${cap.question}`
          : `You're in! Seats confirmed available — quick human check: ${cap.question}`);
        break;
      }
      if (t.state === "CANCELLED") {
        setSession(session.id, { state: "DEAD" });
        say("The house sold out while you waited — the queue closed honestly. Reply MENU to see what else is live.", { end: true });
        break;
      }
      const rank = 1 + (db.query("SELECT COUNT(*) AS c FROM queue_tickets WHERE state = 'WAITING' AND event_id = ? AND lottery_key < ?").get(t.event_id, t.lottery_key) as { c: number }).c;
      say(channel === "ussd" ? `Still #${rank} in line. Reply S.` : `Still in line — live lottery rank ${rank} (arrival order doesn't matter). Reply STATUS to check again.`);
      break;
    }
    case "CAPTCHA": {
      const result = holdSeats(
        { id: session.user_id, email: "", name: "", role: "fan" } as AuthUser,
        { order_id: session.order_id!, captcha_id: session.captcha_id!, captcha_answer: text },
      );
      if (result.ok) {
        const order = result.order as NonNullable<ReturnType<typeof orderView>>;
        const tierRow = db.query("SELECT * FROM tiers WHERE id = ?").get(session.tier_id!) as any;
        const tierName = tierRow.name as string;
        // the same honest from-price the discovery cards show (web quote_json
        // is set at intent time — at HELD the fan sees face + fee + all-in
        // FROM the cheapest rail; the exact total lands with the rail pick)
        const cheapest = fromPriceMinor(event.market, tierRow.price_minor);
        const cheapestQuote = quote(event.market, cheapest.rail, tierRow.price_minor, order.qty);
        const ccy = event.currency;
        const face = tierRow.price_minor * order.qty;
        const serviceFee = cheapestQuote.fan_fee;
        const railMenu = railsMenu(channel, event.market);
        setSession(session.id, { state: "HELD", browse: railMenu.ctx });
        if (channel === "whatsapp") {
          say(`🔒 ${order.qty} × ${tierName} HELD for 8:00.\nTickets: ${formatMinor(face, ccy)}\nService fee: ${formatMinor(serviceFee, ccy)}\nAll-in from ${formatMinor(cheapestQuote.total, ccy)} — the exact total when you pick how to pay. Nothing charged yet.\n\n${railMenu.text}`);
        } else {
          say(`Held 8:00.\n${order.qty}x ${short(tierName, 8)}\nFrom ${formatMinor(cheapestQuote.total, ccy).replace(".00", "")} all-in\n${railMenu.text}`);
        }
        break;
      }
      if (result.code === "CAPTCHA_FAILED") {
        const cap = mintCaptcha();
        setSession(session.id, { state: "CAPTCHA", captcha_id: cap.id, browse: { ...ctx, captcha_q: cap.question } });
        say(channel === "ussd" ? `Wrong. Try: ${cap.question}` : `That wasn't it — fresh one: ${cap.question} (three wrong answers on one challenge invalidate it, same anti-bot rule as web).`);
        break;
      }
      setSession(session.id, { state: "DEAD" });
      if (result.code === "SOLD_OUT") {
        say(`Someone beat us to the last seats — the hold was refused, NOTHING was charged (zero oversell is our hard rule). Reply MENU to browse.`, { end: true });
      } else if (result.code === "LIMIT_EXCEEDED") {
        say(`Per-number purchase limit reached for this ticket type (4 per tier, same as web — no hoarding).`, { end: true });
      } else {
        say(`Hold failed: ${result.message}. Reply MENU to start over.`, { end: true });
      }
      break;
    }
    case "HELD": {
      const n = num(text);
      const railId = n ? ((ctx.rails ?? [])[n - 1] as RailId | undefined) : undefined;
      if (!railId) {
        const railMenu = railsMenu(channel, event.market);
        say(railMenu.text);
        break;
      }
      const result = startPayment(
        { id: session.user_id, email: "", name: "", role: "fan" } as AuthUser,
        session.order_id!,
        railId,
      );
      if (!result.ok) {
        say(`Payment couldn't start: ${result.message}. Reply MENU to start over.`);
        break;
      }
      setSession(session.id, { state: "PAY_PENDING", browse: { ...ctx, intent_id: result.intent.intent_id, rail: railId } });
      // the EXACT all-in total now that the rail is picked (same quote the
      // web checkout freezes on the order at intent time)
      const exact = formatMinor(result.quote.total, result.quote.ccy).replace(".00", "");
      if (railId === "paynow") {
        // EcoCash-class: the confirmation genuinely lands on the phone
        say(channel === "ussd"
          ? `Total ${exact} all-in.\nEcoCash prompt sent.\nApprove it, then reply P.`
          : `Exact total: ${formatMinor(result.quote.total, result.quote.ccy)} all-in — nothing added later. EcoCash prompt sent to ${phone} — approve it on your phone, then reply PAY here; I'll confirm the moment the money lands (window: 30 minutes).`);
      } else {
        // browser rails — the honest conversational limitation: cards/EFT need a screen
        say(channel === "ussd"
          ? `Total ${exact} all-in.\nLink sent by SMS.\nOpen it to pay (30:00).\nReply S for status.`
          : `Exact total: ${formatMinor(result.quote.total, result.quote.ccy)} all-in. ${railId.toUpperCase()} needs a browser — your payment link: ${result.intent.sandbox_url}\nLive for 30 minutes; your claim code arrives the moment payment lands. Reply STATUS to check.`);
        record(session, "outbound",
          `TicketHive: pay for your held tickets here: ${result.intent.sandbox_url} — held 30:00 (order ${session.order_id}).`,
          { kind: "system", meta: { sms: true } });
      }
      armDeliveryPoll(session.id);
      break;
    }
    case "PAY_PENDING": {
      const intent = ctx.intent_id ? (db.query("SELECT * FROM intents WHERE id = ?").get(ctx.intent_id) as any) : null;
      const order = orderView(session.order_id!);
      if (wants(lower, "pay", "p", "paid", "yes", "confirm") && intent && intent.rail === "paynow" && intent.state === "LIVE") {
        // phone-side approval → the SAME signed-webhook capture as web
        fireApproval(intent, "approve");
        const after = orderView(session.order_id!);
        if (after && after.state === "PAID_ISSUED") {
          deliverPasses(loadSession(session.id)!);
          out.push(lastOutbound(session.id)); // the delivery message mirrors the transcript
          end = channel === "ussd";
        } else {
          say(channel === "ussd" ? `Not confirmed yet.\nReply P again or S.` : `Almost — confirmation hasn't landed yet. Reply PAY again or STATUS in a moment.`);
        }
        break;
      }
      if (wants(lower, "status", "s")) {
        if (!order) {
          say("Order not found — reply MENU.", { end: true });
          break;
        }
        if (order.state === "PAID_ISSUED") {
          deliverPasses(loadSession(session.id)!);
          out.push(lastOutbound(session.id));
          end = channel === "ussd";
        } else if (order.state === "PAYMENT_PENDING") {
          const left = order.hold ? Math.max(0, Math.round((new Date(order.hold.expires_at).getTime() - Date.now()) / 60000)) : 0;
          say(channel === "ussd" ? `Waiting on payment.\n${left} min on hold.` : `Still waiting on the payment — ${left} minutes left on the hold. Reply PAY once you've approved the EcoCash prompt.`);
        } else {
          setSession(session.id, { state: "DEAD" });
          say(`The order is ${order.state} — the hold released. ${order.state === "REVERSED" ? "Any late money auto-refunds (we never keep money for seats you didn't get)." : ""} Reply MENU.`, { end: true });
        }
        break;
      }
      say(channel === "ussd" ? `Reply P after approving, or S for status.` : `Reply PAY after approving the prompt, or STATUS to check. Nothing is charged until the PSP confirms.`);
      break;
    }
    case "DONE": {
      say(channel === "ussd"
        ? `Claim code: ${session.claim_code}\nTicketHive app or web -> Claim.`
        : `Your claim code again: ${session.claim_code} — redeem it in the TicketHive app or website (Claim) with your number ${session.phone}. Reply MENU to buy more.`, { end: channel === "ussd" });
      break;
    }
  }
  return { session_id: session.id, replies: out, end };
}

/* ---------------- WhatsApp Cloud API adapter (the S4/S5 wall) ---------------- */

export interface WhatsappReceipt {
  status: number;
  body: Record<string, unknown>;
}

/** Meta webhook verification handshake (the GET every Cloud API app must
 * answer at onboarding): echo hub.challenge iff hub.verify_token matches. */
export function verifyWhatsAppChallenge(url: URL): WhatsappReceipt {
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (mode === "subscribe" && token === WHATSAPP_VERIFY_TOKEN && challenge) {
    return { status: 200, body: { verified: true, challenge } };
  }
  return { status: 403, body: { error: "VERIFY_TOKEN_MISMATCH", message: "webhook verification token mismatch" } };
}

/** The signed inbound webhook — RAW-byte signature verification (the same
 * wall discipline as the PSP rails), then wamid dedup via webhook_receipts,
 * then the conversational core. Status callbacks are acknowledged, ignored. */
export function receiveWhatsApp(headers: Record<string, string>, rawBody: string): WhatsappReceipt {
  const get = (name: string) => Object.entries(headers).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1] ?? "";
  const sig = get("x-hub-signature-256");
  const expected = `sha256=${createHmac("sha256", WHATSAPP_APP_SECRET).update(rawBody).digest("hex")}`;
  if (!sig || sig !== expected) {
    bumpWall("rejected_webhooks");
    return { status: 401, body: { error: "SIGNATURE_INVALID", message: "X-Hub-Signature-256 verification failed — no side effects" } };
  }
  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return { status: 400, body: { error: "BAD_PAYLOAD", message: "invalid JSON" } };
  }
  const change = payload?.entry?.[0]?.changes?.find((c: any) => c?.field === "messages")?.value;
  const message = change?.messages?.[0];
  if (!message) {
    return { status: 200, body: { received: true, ignored: "status" } };
  }
  const wamid = String(message.id ?? "");
  const phone = String(message.from ?? "");
  const text = String(message?.text?.body ?? "").trim();
  if (!wamid || !phone) return { status: 400, body: { error: "BAD_MESSAGE", message: "missing message id or sender" } };
  // exactly-once: the wamid receipt is the wall (same table as the PSP rails)
  try {
    db.run("INSERT INTO webhook_receipts (rail, provider_event_id, receipt_hash, received_at) VALUES ('whatsapp',?,?,?)",
      [wamid, createHmac("sha256", WHATSAPP_APP_SECRET).update(rawBody).digest("hex"), now()]);
  } catch {
    bumpWall("deduped_webhooks");
    return { status: 200, body: { received: true, deduped: true, wamid, message: "replayed message id — deduped, no side effects" } };
  }
  const turn = converse("whatsapp", phone, text);
  return {
    status: 200,
    body: {
      received: true,
      deduped: false,
      wamid,
      session_id: turn.session_id,
      replies: turn.replies,
    },
  };
}

/** Sandbox phone: build a Cloud-API-shaped signed payload and run it through
 * the REAL webhook entry (the signature wall included) — the same role
 * sandboxPay plays for the PSP side. */
export function simulateWhatsAppInbound(phone: string, text: string): WhatsappReceipt {
  const wamid = `wamid.${randomBytes(9).toString("hex").toUpperCase()}`;
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{
      id: "waba_sandbox",
      changes: [{
        field: "messages",
        value: {
          messaging_product: "whatsapp",
          metadata: { display_phone_number: WHATSAPP_DISPLAY_NUMBER, phone_number_id: PHONE_NUMBER_ID },
          contacts: [{ profile: { name: "Sandbox Fan" }, wa_id: phone.replace(/\D/g, "") }],
          messages: [{ from: phone, id: wamid, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: text } }],
        },
      }],
    }],
  });
  const headers = { "x-hub-signature-256": `sha256=${createHmac("sha256", WHATSAPP_APP_SECRET).update(body).digest("hex")}` };
  return receiveWhatsApp(headers, body);
}

/** Build a Cloud-API-shaped payload WITHOUT signing it — the drill's forgery
 * and replay probes use this to prove the wall rejects tampered traffic. */
export function buildWhatsAppPayload(phone: string, text: string, wamid?: string): string {
  return JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{
      id: "waba_sandbox",
      changes: [{
        field: "messages",
        value: {
          messaging_product: "whatsapp",
          metadata: { display_phone_number: WHATSAPP_DISPLAY_NUMBER, phone_number_id: PHONE_NUMBER_ID },
          contacts: [{ profile: { name: "Sandbox Fan" }, wa_id: phone.replace(/\D/g, "") }],
          messages: [{ from: phone, id: wamid ?? `wamid.${randomBytes(9).toString("hex").toUpperCase()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: text } }],
        },
      }],
    }],
  });
}

/** Sign a raw payload with the app secret (the drill's happy-path sends go
 * through the real HTTP webhook with exactly these headers). */
export function signWhatsAppPayload(rawBody: string): Record<string, string> {
  return { "x-hub-signature-256": `sha256=${createHmac("sha256", WHATSAPP_APP_SECRET).update(rawBody).digest("hex")}` };
}

/* ---------------- USSD gateway adapter ---------------- */

export interface UssdReceipt {
  status: number;
  body: Record<string, unknown>;
}

/** Gateway turn (Econet/NetOne-shaped continuation): the gateway re-sends the
 * accumulated input each request under one session id; the trailing segment
 * is this turn's reply. Auth = gateway key header (production: the carrier
 * contract; sandbox: USSD_GATEWAY_KEY). */
export function ussdTurn(sessionId: string, phone: string, text: string, gatewayKey: string): UssdReceipt {
  if (gatewayKey !== USSD_GATEWAY_KEY) {
    return { status: 401, body: { error: "GATEWAY_KEY_INVALID", message: "USSD gateway key rejected" } };
  }
  if (!sessionId || !phone) return { status: 400, body: { error: "BAD_REQUEST", message: "session_id and phone required" } };
  // gateway semantics: *848#*2*1 → replies ["2","1"]; the first dial carries no reply
  const segments = text.split("*").map((s) => s.replace(/#$/, "").trim());
  const reply = segments.length > 1 ? segments[segments.length - 1] : "";
  converse("ussd", phone, reply, { sessionId });
  // the gateway page is the last MENU row — system rows (e.g. the claim-code
  // SMS copy) ride the transcript but are NOT the phone screen
  const last = db
    .query("SELECT text, meta_json FROM channel_messages WHERE session_id = ? AND direction = 'outbound' AND kind = 'menu' ORDER BY id DESC LIMIT 1")
    .get(sessionId) as { text: string; meta_json: string } | undefined;
  const meta = last ? (JSON.parse(last.meta_json ?? "{}") as { resp_type?: string }) : {};
  return {
    status: 200,
    body: {
      session_id: sessionId,
      resp: last?.text ?? "",
      resp_type: meta.resp_type === "end" ? "end" : "continue",
      service_code: USSD_SERVICE_CODE,
      chars: last?.text.length ?? 0,
    },
  };
}

/* ---------------- claim redemption (web/PWA side) ---------------- */

export interface ClaimReceipt {
  status: number;
  body: Record<string, unknown>;
}

/** Redeem a claim code: the phone must match the ordering number (normalized
 * on the last 9 digits — gateway formats differ), the order must be
 * PAID_ISSUED, and a code redeems exactly once. On success the claiming fan
 * account holds the order (My passes joins pass_claims). */
export function redeemClaim(user: AuthUser, code: string, phone: string): ClaimReceipt {
  const normalized = (code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!normalized) return { status: 400, body: { error: "BAD_REQUEST", message: "claim code required" } };
  const row = db.query("SELECT * FROM pass_claims WHERE code = ?").get(normalized) as
    | { code: string; order_id: string; channel: string; phone: string; state: string; claimed_by: string | null; kind?: string }
    | undefined;
  if (!row) return { status: 404, body: { error: "NOT_FOUND", message: "unknown claim code" } };
  if (row.state === "CLAIMED") {
    return { status: 409, body: { error: "ALREADY_CLAIMED", message: "this code was already claimed" } };
  }
  // 2026-11-25 (R4): TRANSFER-kind codes ride the same /?claim landing but
  // redeem through the transfer hand-off (per-right ownership, fresh rotating
  // pass for the claimer, phone binding scoped to the transfer's own number)
  if (row.kind === "TRANSFER") {
    const res = claimTransfer(user, { code: normalized, phone });
    if (!res.ok) return { status: res.status, body: { error: res.code, message: res.message } };
    return { status: 200, body: res.value };
  }
  if (lastDigits(row.phone) !== lastDigits(phone ?? "")) {
    return { status: 403, body: { error: "WRONG_NUMBER", message: "claim codes are bound to the phone number that ordered — enter that number" } };
  }
  const order = orderView(row.order_id);
  if (!order || order.state !== "PAID_ISSUED") {
    return { status: 409, body: { error: "NOT_CLAIMABLE", message: `order is ${order?.state ?? "missing"} — only paid, issued orders claim` } };
  }
  db.run("UPDATE pass_claims SET state = 'CLAIMED', claimed_by = ?, claimed_at = ? WHERE code = ? AND state = 'OPEN'", [user.id, now(), normalized]);
  const passes = (order.passes as { right_id: string }[]).map((p) => ({ ...p, display: displayFor(p.right_id) }));
  return {
    status: 200,
    body: {
      claimed: normalized,
      order_id: row.order_id,
      channel: row.channel,
      order,
      passes,
      message: `Claimed — ${passes.length} pass${passes.length > 1 ? "s" : ""} are now in My passes with live rotating codes.`,
    },
  };
}

/* ---------------- ops reads (the console + the drill) ---------------- */

export function listSessions(channel?: string, limit = 40) {
  const rows = (channel
    ? db.query("SELECT * FROM channel_sessions WHERE channel = ? ORDER BY updated_at DESC LIMIT ?").all(channel, limit)
    : db.query("SELECT * FROM channel_sessions ORDER BY updated_at DESC LIMIT ?").all(limit)) as Session[];
  return rows.map((s) => ({
    id: s.id,
    channel: s.channel,
    phone: s.phone,
    state: s.state,
    event_id: s.event_id,
    order_id: s.order_id,
    claim_code: s.claim_code,
    created_at: s.created_at,
    updated_at: s.updated_at,
    messages: (db.query("SELECT COUNT(*) AS c FROM channel_messages WHERE session_id = ?").get(s.id) as { c: number }).c,
  }));
}

export function transcript(sessionId: string) {
  const s = loadSession(sessionId);
  if (!s) return null;
  const messages = db
    .query("SELECT id, direction, kind, template, text, meta_json, created_at FROM channel_messages WHERE session_id = ? ORDER BY id")
    .all(sessionId) as any[];
  return {
    session: { id: s.id, channel: s.channel, phone: s.phone, state: s.state, order_id: s.order_id, claim_code: s.claim_code, created_at: s.created_at, updated_at: s.updated_at },
    messages: messages.map((m) => ({ ...m, meta: m.meta_json ? JSON.parse(m.meta_json) : null, meta_json: undefined })),
    order: s.order_id ? orderView(s.order_id) : null,
  };
}

/** Derived channel ops metrics — every number read from the tables (no
 * hand-maintained counters): the drill and the console render from here. */
export function channelMetrics() {
  const count = (sql: string) => (db.query(sql).get() as { c: number }).c;
  const waReplay = (db.query("SELECT deduped_webhooks AS v FROM rails_state WHERE rail = 'whatsapp'").get() as { v: number } | undefined)?.v ?? 0;
  const waForged = (db.query("SELECT rejected_webhooks AS v FROM rails_state WHERE rail = 'whatsapp'").get() as { v: number } | undefined)?.v ?? 0;
  const orders = count("SELECT COUNT(DISTINCT s.order_id) AS c FROM channel_sessions s WHERE s.order_id IS NOT NULL");
  const paid = count("SELECT COUNT(DISTINCT s.order_id) AS c FROM channel_sessions s JOIN orders o ON o.id = s.order_id WHERE s.order_id IS NOT NULL AND o.state = 'PAID_ISSUED'");
  const ussdMenu = db
    .query("SELECT COALESCE(MAX(LENGTH(text)),0) AS m, COUNT(*) AS c FROM channel_messages WHERE channel = 'ussd' AND direction = 'outbound' AND kind = 'menu'")
    .get() as { m: number; c: number };
  return {
    sessions: {
      total: count("SELECT COUNT(*) AS c FROM channel_sessions"),
      whatsapp: count("SELECT COUNT(*) AS c FROM channel_sessions WHERE channel = 'whatsapp'"),
      ussd: count("SELECT COUNT(*) AS c FROM channel_sessions WHERE channel = 'ussd'"),
      by_state: db.query("SELECT state, COUNT(*) AS c FROM channel_sessions GROUP BY state ORDER BY c DESC").all(),
    },
    messages: {
      total: count("SELECT COUNT(*) AS c FROM channel_messages"),
      inbound: count("SELECT COUNT(*) AS c FROM channel_messages WHERE direction = 'inbound'"),
      outbound: count("SELECT COUNT(*) AS c FROM channel_messages WHERE direction = 'outbound'"),
      templates: count("SELECT COUNT(*) AS c FROM channel_messages WHERE kind = 'template'"),
    },
    orders: {
      created_via_channel: orders,
      paid_issued: paid,
      conversion_pct: orders ? Math.round((100 * paid) / orders) : 0,
    },
    wall: {
      whatsapp_replayed_deduped: waReplay,
      whatsapp_forged_rejected: waForged,
    },
    ussd: {
      menus_sent: ussdMenu.c,
      max_menu_chars: ussdMenu.m,
      menu_limit: USSD_MENU_LIMIT,
      within_limit: ussdMenu.m <= USSD_MENU_LIMIT,
    },
    claims: {
      minted: count("SELECT COUNT(*) AS c FROM pass_claims"),
      claimed: count("SELECT COUNT(*) AS c FROM pass_claims WHERE state = 'CLAIMED'"),
      open: count("SELECT COUNT(*) AS c FROM pass_claims WHERE state = 'OPEN'"),
    },
    service_code: USSD_SERVICE_CODE,
  };
}
