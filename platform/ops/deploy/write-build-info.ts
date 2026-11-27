/**
 * write-build-info.ts — stamps the repo with its build identity.
 * TH-CATALOG-INGEST-UX-01 §1 (deployment reconciliation): every build and
 * every deploy records WHICH source it runs, so a published runtime can be
 * identified from the outside (the footer badge reads this file via
 * src/lib/build-info.ts; the engine's /api/health build block reads it too).
 *
 * Run BEFORE `next build` (and before engine start in deploy.sh):
 *
 *   bun platform/ops/deploy/write-build-info.ts          # git working tree
 *   BUILD_SHA=… BUILD_BRANCH=… BUILD_TIME=… bun …        # CI override
 *
 * Writes build-info.json at the repo root (gitignored — it is a build
 * artifact, not source). Idempotent; overwrites on every run.
 */
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const quiet = (cmd: string): string => {
  try {
    return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};

const sha = process.env.BUILD_SHA || quiet("git rev-parse HEAD") || "unknown";
const branch = process.env.BUILD_BRANCH || quiet("git rev-parse --abbrev-ref HEAD") || "";
const dirty = quiet("git status --porcelain").length > 0;
const built_at = process.env.BUILD_TIME || new Date().toISOString();
const source = process.env.BUILD_SHA ? "ci-env" : dirty ? "git-dirty" : "git-clean";

const info = { sha, branch, built_at, source, dirty };
writeFileSync("build-info.json", JSON.stringify(info, null, 2) + "\n");
console.log(
  `[build-info] sha=${sha.slice(0, 12)} branch=${branch || "—"} ${dirty ? "(dirty tree)" : "(clean)"} built_at=${built_at} source=${source}`,
);
