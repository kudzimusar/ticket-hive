# engine-core test battery — LR05 (2026-11-26)

The independent negative-test + invariant battery of moderator directive
`TH-REA-GAP-CLOSURE-R2-R8-01-LR05` §4/§5. File prefixes map to the review
concerns: `s01-…` static demo credentials · `s02-…` portal code concurrency ·
`s03-…` portal rate limiting · `s04-…` session security · `s05-…` venue
ownership · `s06-…` financial consistency · `harness-probe` the harness itself.

## Harness rules (CRITICAL)

1. **Env before dynamic import.** Static ESM imports hoist above any
   `process.env` assignment, so the engine must be imported dynamically
   AFTER setting the overrides:

   ```ts
   process.env.ENGINE_DB_PATH = process.env.ENGINE_DB_PATH ?? "/tmp/tht-s02.db";
   process.env.ENGINE_PORT = process.env.ENGINE_PORT ?? "3022";
   import { rmSync } from "node:fs";
   rmSync(process.env.ENGINE_DB_PATH, { force: true });
   const base = `http://localhost:${process.env.ENGINE_PORT}`;
   await import("../src/index"); // schema + seedIfEmpty + Bun.serve
   import { test, expect } from "bun:test";
   ```

   (`harness-probe.test.ts` is the working reference — start from it.)

2. **Never touch the live rig.** Port 3021 and `data/engine.db` belong to the
   live sandbox engine; tests always use an `ENGINE_DB_PATH` under `/tmp` and
   a port ≠ 3021. The default in each file must remain overridable
   (`process.env.ENGINE_PORT ?? "<file's default>"`).

3. **One file = one process = one fresh fixture.** `bun test` shares a process
   across files when run bare, which would share one engine + one DB across
   concerns — so the orchestrator always invokes files individually:
   `cd mini-services/engine-core && bun test tests/<file>.test.ts`
   (see `platform/ops/ci/engine-tests.sh`).

4. **HTTP-wall posture.** Negative tests exercise the REAL route wall
   (RBAC, isolation, idempotency, invariants) via `fetch()` against the booted
   engine — not internal function calls — so the assertions certify the
   behavior clients can actually reach.

5. **Honesty.** A concern that cannot be tested is reported as such in the
   review report; tests never assert a claim the source does not support.
