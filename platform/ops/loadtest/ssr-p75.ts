/**
 * SSR latency measurement — S2 acceptance: "p75 server response < 300ms
 * (est.)" (Phase 1 plan view 5). Measures the Next.js server-rendered
 * discovery page (100-event catalog) and an event page (`/?event=<slug>`).
 *
 * Honest context: this runs against the dev-mode server (the sandbox
 * forbids production builds); dev adds compile-check overhead per request,
 * so these numbers are an UPPER bound — the hosted runner measures the
 * production build in CI (ci.yml web job).
 *
 * Usage: bun platform/ops/loadtest/ssr-p75.ts [--n 60] [--concurrency 4]
 */
import { writeFileSync, mkdirSync } from "node:fs";

const args = process.argv.slice(2);
const arg = (name: string, def: number) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : def;
};
const N = arg("n", 60);
const CONCURRENCY = arg("concurrency", 4);
const BASE = "http://127.0.0.1:3000";
const EVENT_SLUG = "harare-praise-night";

function pct(arr: number[], p: number): number {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}

async function measure(url: string): Promise<number[]> {
  const times: number[] = [];
  let cursor = 0;
  const t0 = Date.now();
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (;;) {
        const i = cursor++;
        if (i >= N) return;
        const r0 = performance.now();
        const res = await fetch(url, { cache: "no-store" });
        await res.arrayBuffer();
        if (res.status === 200) times.push(performance.now() - r0);
      }
    }),
  );
  const wall = Date.now() - t0;
  console.log(`${url} → ${times.length}/${N} ok · wall ${wall}ms · ~${(times.length / (wall / 1000)).toFixed(0)} rps`);
  return times;
}

async function main() {
  // warm both routes (dev-mode compile on first hit)
  await fetch(BASE, { cache: "no-store" }).then((r) => r.arrayBuffer());
  await fetch(`${BASE}/?event=${EVENT_SLUG}`, { cache: "no-store" }).then((r) => r.arrayBuffer());

  const home = await measure(BASE);
  const event = await measure(`${BASE}/?event=${EVENT_SLUG}`);

  const out = {
    date: new Date().toISOString(),
    mode: "next dev (sandbox) — production build measured in CI (ci.yml)",
    n: N,
    concurrency: CONCURRENCY,
    discovery: {
      samples: home.length,
      p50_ms: Math.round(pct(home, 50)),
      p75_ms: Math.round(pct(home, 75)),
      p95_ms: Math.round(pct(home, 95)),
      max_ms: Math.round(Math.max(...home)),
      budget_p75_ms: 300,
      pass: pct(home, 75) < 300,
    },
    event_page: {
      slug: EVENT_SLUG,
      samples: event.length,
      p50_ms: Math.round(pct(event, 50)),
      p75_ms: Math.round(pct(event, 75)),
      p95_ms: Math.round(pct(event, 95)),
      max_ms: Math.round(Math.max(...event)),
      budget_p75_ms: 300,
      pass: pct(event, 75) < 300,
    },
  };
  const dir = new URL("../../../platform/ops/loadtest/results/", import.meta.url).pathname;
  mkdirSync(dir, { recursive: true });
  const file = `${dir}ssr-p75-${new Date().toISOString().slice(0, 10)}-c${CONCURRENCY}.json`;
  writeFileSync(file, JSON.stringify(out, null, 1));
  console.log(`\ndiscovery: p50 ${out.discovery.p50_ms}ms · p75 ${out.discovery.p75_ms}ms · p95 ${out.discovery.p95_ms}ms (budget <300ms) → ${out.discovery.pass ? "PASS" : "FAIL"}`);
  console.log(`event page: p50 ${out.event_page.p50_ms}ms · p75 ${out.event_page.p75_ms}ms · p95 ${out.event_page.p95_ms}ms (budget <300ms) → ${out.event_page.pass ? "PASS" : "FAIL"}`);
  console.log(`results → ${file}`);
  if (!out.discovery.pass || !out.event_page.pass) process.exit(1);
}

main().catch((e) => { console.error("[ssr-p75] fatal:", e); process.exit(1); });
