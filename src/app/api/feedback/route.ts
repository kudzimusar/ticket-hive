import { NextResponse } from "next/server";
import { db } from "@/lib/db";

/**
 * Fan feedback API (home page v3, 2026-11-22) — the floating feedback
 * button's real store. First-party and low-data: a topic, a message, an
 * optional contact. POST persists; GET returns the most recent entries
 * (the Track A console's fan-voice readout).
 */

const TOPICS = new Set(["discovery", "checkout", "passes", "gate", "other"]);
const MAX_MESSAGE = 2000;
const MAX_CONTACT = 200;

export async function POST(req: Request) {
  if (process.env.TH_PREVIEW_MODE === "1") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const { topic, message, contact } = (body ?? {}) as {
    topic?: string;
    message?: string;
    contact?: string;
  };

  if (!topic || !TOPICS.has(topic)) {
    return NextResponse.json({ error: "topic must be one of: discovery, checkout, passes, gate, other" }, { status: 400 });
  }
  if (!message || typeof message !== "string" || !message.trim()) {
    return NextResponse.json({ error: "message is required" }, { status: 400 });
  }
  if (message.length > MAX_MESSAGE) {
    return NextResponse.json({ error: `message too long (max ${MAX_MESSAGE} chars)` }, { status: 400 });
  }
  if (contact && (typeof contact !== "string" || contact.length > MAX_CONTACT)) {
    return NextResponse.json({ error: `contact too long (max ${MAX_CONTACT} chars)` }, { status: 400 });
  }

  try {
    const row = await db.fanFeedback.create({
      data: { topic, message: message.trim(), contact: contact?.trim() || null },
    });
    return NextResponse.json({ ok: true, id: row.id }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "failed to store feedback" }, { status: 500 });
  }
}

export async function GET(req: Request) {
  if (process.env.TH_PREVIEW_MODE === "1") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const url = new URL(req.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 5), 1), 50);
  try {
    const [rows, total] = await Promise.all([
      db.fanFeedback.findMany({ orderBy: { createdAt: "desc" }, take: limit }),
      db.fanFeedback.count(),
    ]);
    return NextResponse.json({ total, rows });
  } catch {
    return NextResponse.json({ error: "failed to read feedback" }, { status: 500 });
  }
}
