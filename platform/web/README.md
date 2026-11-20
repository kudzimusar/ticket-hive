# web/ — Next.js PWA (fan journey)

The web package is the **Next.js 16 App Router PWA living at the repository
root** (`src/app`, `src/components`, `next.config.ts`). In the production
monorepo it is mounted as `web/`. It consumes the on-sale engine and
payment adapters through the API gateway.

## Fan journey screens (master plan view 12 — web/PWA first, Rule R4)

| Screen | Notes |
| --- | --- |
| Discover | Event list, city/category filters, low-data mode strips imagery |
| Event page | Event object, zones, price tiers, all-in preview |
| All-in price | Itemized pre-checkout (face + fan fee + payment line + VAT) — anti-drip |
| Hold / reserve | Server-authoritative hold, TTL countdown (8 min), captcha gate |
| Pay | Rail picker by market (R2), PSP-hosted fields, 3DS where applicable |
| Confirmation | PAID/ISSUED receipt, pass deep-link, order correlation ID |
| My passes | Rotating pass QR, wallet add, offline expiry notice + refresh |

## PWA requirements (view 12)

- Installable from day one — manifest + service worker; zero app-store dependency.
- Offline shell: app shell precached; passes and confirmations readable offline.
- Low-data mode: first load ≤150KB (target) under the 200KB-on-3G P1 cap;
  lazy imagery + data-saver toggle.
- Lighthouse budgets enforced in CI: performance ≥90, accessibility ≥90
  (WCAG 2.1 AA), best practices ≥90.
