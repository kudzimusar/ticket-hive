import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";

/**
 * Evidence viewer API — serves filed Phase 0 evidence documents
 * (markdown only) from platform/ops/** for the clearance ticker's
 * "view proof" affordance. Path-traversal guarded; nothing outside
 * the ops corpus is readable.
 */

const ROOT = path.join(process.cwd(), "platform", "ops");

export async function GET(req: Request) {
  if (process.env.TH_PREVIEW_MODE === "1") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const url = new URL(req.url);
  // Accept both "platform/ops/reports/x.md" (repo-relative) and
  // "reports/x.md" (root-relative) — normalize to root-relative.
  let rel = url.searchParams.get("path") ?? "";
  const PREFIX = "platform/ops/";
  if (rel.startsWith(PREFIX)) rel = rel.slice(PREFIX.length);

  const resolved = path.resolve(ROOT, rel);
  if (
    !resolved.startsWith(ROOT + path.sep) ||
    !resolved.endsWith(".md") ||
    rel.includes("..")
  ) {
    return NextResponse.json({ error: "invalid evidence path" }, { status: 400 });
  }

  try {
    const content = await readFile(resolved, "utf8");
    return NextResponse.json({ path: `platform/ops/${rel}`, content });
  } catch {
    return NextResponse.json({ error: "evidence not found" }, { status: 404 });
  }
}
