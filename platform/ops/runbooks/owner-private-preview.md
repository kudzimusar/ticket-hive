# TicketHive Owner preview

Use this runbook after an independent ACCEPT for the exact GitLab Draft MR head and a green pipeline on that same SHA. Work item #6 records source custody and the deployment decision. The protected preview covers event discovery, event details and quotes, public synthetic submissions, Back Office sign-in, Catalogue, Demo Studio and the reviewer workspace. Checkout, operational consoles, provider ingress and feedback are outside the protected preview's route scope.

## Host preparation

Use an Owner-approved persistent machine and an isolated clean checkout of the accepted SHA. Keep host access on its existing approved terminal or time-limited secure delegation. Use Bun and a production Next.js build. Allocate a fresh owner-only directory on persistent disk, outside the checkout and outside any web root. Resolve the directory to its canonical absolute path. Create an empty regular file named `.tickethive-synthetic-preview` inside it to mark the fixture.

Set the following values in both engine and web process environments, using values from the approved host. Substitute the actual persistent directory and verify the Git identity before building.

```bash
export TH_PREVIEW_MODE=1 TH_ENV=public NODE_ENV=production ENGINE_DEMO_TOKENS=0
export TH_ENGINE_HOST=127.0.0.1 TH_PORT=3021
export TH_PREVIEW_DATA_DIR=/absolute/private/tickethive-preview
export TH_DB_PATH="$TH_PREVIEW_DATA_DIR/engine.sqlite"
export TH_MAIL_OUTBOX_DIR="$TH_PREVIEW_DATA_DIR/mail-outbox"
export TH_SUBMISSION_MAIL_MODE=local-dev
export TH_PARTNER_WEBHOOK_PROVIDER=disabled TH_SEARCH_PROVIDER=disabled
export TH_MAIL_TRANSPORT=disabled TH_AI_PROVIDER=disabled TH_MAP_PROVIDER=disabled
unset ENGINE_DB_PATH ENGINE_PORT
export BUILD_SHA="$(git rev-parse --verify HEAD)"
export BUILD_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
```

Run frozen Bun installs at the root and in `mini-services/engine-core`. Generate Prisma with `bun run db:generate` at the root and run `bun run build`. In separate supervised processes, start the engine with `bun src/index.ts` from `mini-services/engine-core` and the web app with `HOSTNAME=127.0.0.1 PORT=3000 bun .next/standalone/server.js` from the checkout root. Run the processes as a dedicated non-admin account. Do not use the local demo deploy or database bootstrap scripts for this preview.

Verify both listeners bind to loopback and engine health reports the accepted SHA, `preview: true`, production mode, disabled demo bearer authentication and disabled outbound providers. Confirm the same-origin health endpoint and the footer's `data-build-sha` match. Verify direct Next evidence and feedback routes, engine ingress, and financial routes are denied through the frontend. Never expose the fixture directory or engine listener.

## Owner access and teardown

Only after the local gates pass, run Cloudflare Protected Quick Tunnel with cloudflared 2026.9.3 or later, `--url http://127.0.0.1:3000` and an individual `--allowed-mail` value configured by the operator. Keep the process running and share its generated HTTPS link privately after the separate-browser denial and allowlisted mailbox PIN checks. The hostname changes when the tunnel is recreated. There is no uptime guarantee or SSE support, and the request limit is 200 in flight. Stopping the tunnel revokes access for all visitors.

For Back Office, issue a four-hour synthetic staff or admin session from the engine directory in an interactive secure host terminal with the same fixture environment. Run `bun src/preview-session.ts issue staff` or use `admin` for the separate admin role. Transfer the issued token only through the approved private channel. Use its synthetic email and access token at `/?staff=1`. Rotate or revoke using the same script with `issue` or `revoke`. For the synthetic public submission verification flow, the host operator reads the private local outbox and supplies a fixture-only code privately.

Record and verify the actual external user acceptance, including contrast between anonymous, staff and admin roles. Restart the two supervised app processes while preserving the fixture directory. For backup and restore, stop the engine cleanly, copy the SQLite DB and any accompanying sidecar files together to verified private storage, and test restoration into a separate isolated fixture directory. Keep the live fixture in place until the restore check passes. For teardown stop the tunnel, revoke synthetic sessions and stop the application processes. Keep any required evidence private.
