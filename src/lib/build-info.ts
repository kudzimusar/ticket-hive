/**
 * build-info.ts (SERVER-ONLY) — the build/version identification source
 * (TH-CATALOG-INGEST-UX-01 §1, deployment reconciliation).
 *
 * Precedence:
 *   1. BUILD_SHA / BUILD_BRANCH / BUILD_TIME env (set by the deploy
 *      pipeline / production runtime);
 *   2. build-info.json at the repo root (written by
 *      platform/ops/deploy/write-build-info.ts before every build);
 *   3. "dev" (a bare, unbuilt sandbox run — itself an honest signal).
 *
 * Consumed by src/app/page.tsx (SSR) and passed DOWN to the client tree as
 * a plain string prop — never imported from a client component (no fs at
 * runtime in the browser bundle). The engine mirrors the same precedence
 * in its /api/health build block, so the web badge and the engine's
 * self-report agree.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface BuildInfo {
  sha: string;
  branch: string;
  built_at: string;
  source: string;
}

let cached: BuildInfo | null = null;

export function getBuildInfo(): BuildInfo {
  if (cached) return cached;
  if (process.env.BUILD_SHA) {
    cached = {
      sha: process.env.BUILD_SHA,
      branch: process.env.BUILD_BRANCH ?? "",
      built_at: process.env.BUILD_TIME ?? "",
      source: "env",
    };
    return cached;
  }
  try {
    const raw = readFileSync(join(process.cwd(), "build-info.json"), "utf8");
    const info = JSON.parse(raw) as Partial<BuildInfo>;
    cached = {
      sha: info.sha ?? "unknown",
      branch: info.branch ?? "",
      built_at: info.built_at ?? "",
      source: info.source ?? "build-info.json",
    };
    return cached;
  } catch {
    cached = { sha: "dev", branch: "", built_at: "", source: "unbuilt-workspace" };
    return cached;
  }
}

/** The footer's one-line badge: `build <sha8> · <date> · <source>`. */
export function getBuildBadge(): string {
  const b = getBuildInfo();
  const sha = b.sha.slice(0, 8);
  const day = b.built_at ? b.built_at.slice(0, 10) : "";
  const via = b.branch && b.branch !== "main" ? ` · ${b.branch}` : "";
  return `build ${sha}${day ? ` · ${day}` : ""}${via} · ${b.source}`;
}
