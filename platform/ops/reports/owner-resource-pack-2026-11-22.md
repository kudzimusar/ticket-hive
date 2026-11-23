# THE OWNER RESOURCE PACK — every real-world item, where to go, what to bring (Rule R7)

> **Date:** 2026-11-22 · **Audience:** the founder (sole principal).
> **Trigger:** *"Create an artifact with details, including URLs, that can help me
> provide and fill all the above-requested resources."* — the §5 handoff list of
> the progress report (credential landings · G1–G3/G8 · VERIFY V1–V9 · POS VAT),
> plus the Phase 2 pull-forward items named in the same session.
> **Honesty frame (R7):** engineering is done, drill-verified, and staged
> in-tree for every item below. What is listed here are the actions only the
> owner can take, with the real-world URLs to take them at. Nothing below is
> claimed done until its evidence lands (dated report + registry flip).
> **Two layers, kept distinct:** the sandbox engine/ledgers are GA-state
> evidence; production money and production deploys begin when these items
> land. Every URL below is a real-world service.

---

## 0. Priority order (what unblocks what)

| # | Item | Unblocks | Why this order |
|---|---|---|---|
| 1 | **Credential landings** (GitHub · AWS · deploy) | hosted CI, af-south-1 deploy, auto-deploy | every other hosted proof depends on the deploy target existing |
| 2 | **V1 — Stripe ZA written confirmation** | VERIFY gate #1 of 9 | the single named "first among them"; a support ticket today, answered in writing |
| 3 | **G1 counsel retainer** (protects the Dec 18 PSP review) | POS VAT · contracts · FTO · KYC/AML programs | the Dec 18 session is already staged with a full brief |
| 4 | **G3 PSP countersignatures** (Feb 1 / Feb 5) | production payment capture | packs drafted + routed; the promotion runbook executes on signature |
| 5 | **G2 entities + safeguarded accounts** | real payouts, real banking | longest external lead time (banks KYC) — start in parallel |
| 6 | **G8 baseline lock** (Dec 22–28) + investor pack | the fundraising evidence base | the vault is already the pack; lock is a founder decision |
| 7 | **G4 core-8 hiring** | ops depth beyond the on-call rotation | the live rotation carries ops until then |
| 8 | **Phase 2 accounts** (WhatsApp BSP · telco USSD · KE/NG/GH rails) | P2-S1..S5 | pull-forward: open accounts while Phase 2 engineering runs |

---

## 1. Production-posture credential landings (residual #1–3)

### 1.1 GitHub — hosted repo + Actions runner

**Our side (done):** `.github/workflows/ci.yml` committed; the CI ran green on
the sandbox toolchain (fmt clean · clippy -D warnings clean · 66/66 tests);
the first push is EXECUTED at `efe8b4f` against the local origin
(`platform/remotes/tickethive-origin.git`). The moment the repo is hosted, the
same workflow fires on GitHub's runners.

**Where to go:**

| Action | URL |
|---|---|
| Create the GitHub organization | https://github.com/organizations/plan |
| Create the hosted repository | https://github.com/new |
| Actions settings (enable workflows) | https://github.com/{org}/{repo}/settings/actions |
| Billing / included runner minutes | https://github.com/settings/billing |
| About GitHub-hosted runners | https://docs.github.com/en/actions/using-github-hosted-runners/about-github-hosted-runners |
| Actions quickstart (context) | https://docs.github.com/en/actions/quickstart |

**What you bring:** the org/repo name choice; push access (we hand you the
remote URL, or you add our deploy key at
`https://github.com/{org}/{repo}/settings/keys`).
**What lands:** first hosted CI run (green) → dated report
`ci-hosted-first-run-{date}.md`; the runner residual closes.

### 1.2 AWS af-south-1 — terraform apply

**Our side (done):** the full estate is authored in
`platform/ops/infra/` — `network.tf` · `compute.tf` · `database.tf` ·
`edge.tf` · `observability.tf` · `outputs.tf` · `versions.tf` ·
`environments/staging.tfvars` — pinned providers, af-south-1 (Cape Town)
targeted for data-residency posture. `terraform plan` is clean on the sandbox.

**Where to go:**

| Action | URL |
|---|---|
| Create the AWS account | https://portal.aws.amazon.com/billing/signup |
| af-south-1 console | https://af-south-1.console.aws.amazon.com |
| IAM (create the deploy role/user) | https://console.aws.amazon.com/iamv2/home |
| Region enablement if af-south-1 is not listed | https://console.aws.amazon.com/billing/home#/account (Settings → Regions) |
| Terraform CLI install | https://developer.hashicorp.com/terraform/tutorials/aws-get-started/install-cli |
| AWS provider reference | https://registry.terraform.io/providers/hashicorp/aws/latest/docs |

**What you bring:** the AWS account; an IAM user or role for terraform
(programmatic keys, least-privilege — we hand you the exact policy JSON); an
S3 bucket name for remote state; the apply approval.
**What lands:** `terraform apply` on staging → dated report with the outputs
(load balancer URL, RDS endpoint, edge distribution) → the deploy-target
residual closes.

### 1.3 Hosted auto-deploy

**Our side (done):** the deploy script + deploy ledger
(`platform/ops/deploy/deploy.sh`, `deploys.jsonl`) and the CI extension point
in `ci.yml`. Two honest options:

| Option | URL | Fit |
|---|---|---|
| AWS Amplify (in-estate, af-south-1) | https://aws.amazon.com/amplify/ | keeps the whole estate in one terraform-governed account |
| GitHub Actions → ECS/EC2 (in-estate) | https://docs.github.com/en/actions/deployment/about-deployments | extends the ci.yml we already run |
| Vercel (Next.js-native) | https://vercel.com | fastest, but no af-south-1 region — weaker data-residency story |

**What you bring:** the platform choice + its credentials as GitHub secrets
(naming per `platform/ops/psp-agreements/credential-handoff-runbook.md` —
nothing in-tree).
**What lands:** first hosted auto-deploy (push → live URL) → dated report →
residual #3 closes, and the public status page (floor row 88) stands up on
the same target.

---

## 2. G1 — counsel retainer + the Dec 18 PSP legal review

**Our side (done, the whole bundle is staged in-tree):**

| Document | Path |
|---|---|
| Counsel handoff cover brief | `platform/ops/clean-room/g1-counsel-handoff.md` |
| Clean-room audit (PASS, findings remediated) | `platform/ops/clean-room/audit-2026-11-20.md` |
| Teardown target matrix (R5 discipline) | `platform/ops/clean-room/teardown-target-matrix.md` |
| Pass FTO tech brief (rotating-code math) | `platform/ops/clean-room/pass-fto-tech-brief.md` |
| One-session PSP review brief (Dec 18) | `platform/ops/psp-agreements/legal-review-brief-2026-12-18.md` |
| The four PSP agreement packs | `platform/ops/psp-agreements/{paynow,paystack,stripe,paypal}-agreement.md` |

**Where to go:**

| Action | URL |
|---|---|
| Law Society of South Africa (attorney referral) | https://www.lssa.org.za |
| Law Society of Zimbabwe (referral) | https://lsz.org.zw |

**What you bring:** the retainer (a TMT/commercial firm with payments
experience; ZA counsel for the ZA entity, ZW counsel for ZW); an NDA covering
the bundle; the Dec 18 calendar hold.
**What lands:** retainer copy + the session's dated minutes →
`g1-counsel-engaged-{date}.md`; POS VAT fee-basis (§7) and V5/V9 contract
templates follow from the same engagement.

---

## 3. G2 — entities + safeguarded client-money accounts

**Our side (done):** the ledger architecture is the safeguarding evidence base
(safeguarded float accounts per market, daily three-way recon zero-discrepancy
at 104k+ journal events); the account structure is documented in the ledger
crate (`platform/ledger/`) and the S5/S8 sprint reports.

**Where to go (ZA):**

| Action | URL |
|---|---|
| CIPC — register the private company | https://www.cipc.co.za |
| SARS — income tax + VAT registration | https://www.sars.gov.za |
| Standard Bank (business banking) | https://www.standardbank.co.za/southafrica/personal |
| FNB (business banking) | https://www.fnb.co.za |
| RMB (corporate/institutional) | https://www.rmb.co.za |
| Nedbank (business banking) | https://www.nedbank.co.za |

**Where to go (ZW):**

| Action | URL |
|---|---|
| DCIP — Deeds, Companies & Intellectual Property Office (company registration) | https://www.dcip.gov.zw |
| ZIMRA — tax clearance + VAT | https://www.zimra.co.zw |
| RBZ — exchange-control approvals (PSP settlement, international receipts) | https://www.rbz.co.zw |
| Stanbic Bank Zimbabwe | https://www.stanbicbank.co.zw |
| ZB Bank | https://www.zbbank.co.zw |
| Ecobank Zimbabwe | https://www.ecobank.com/zimbabwe |
| Steward Bank | https://www.stewardbank.co.zw |

**What you bring:** incorporation documents + UBO/KYC pack; the safeguarding
terms **in writing** (client money segregated from operating funds — this is
the same discipline the ledger enforces technically).
**What lands:** registration numbers + bank confirmation letters →
`g2-entities-banking-{date}.md`; real T+3 payouts can then flow (the payout
core is S8/GA-proven; only the destination is pending).

---

## 4. G3 — vendor countersignatures (the four rails)

**Our side (done):** four agreement packs drafted and routed (fees pinned to
the adapter code); per-rail promotion runbook
(`platform/ops/psp-agreements/promotion-runbook.md`: countersign → credential
intake → webhook registration → smoke capture → duplicate/forgery probes →
refund probe → recon dry run); credential handoff runbook (two-channel
handoff, nothing in-tree).

| Rail | Vendor portal | Agreement pack | Sign-by |
|---|---|---|---|
| Paynow (EcoCash · OneMoney · InnBucks · ZimSwitch) | https://www.paynow.co.zw · docs https://docs.paynow.co.zw | `paynow-agreement.md` | 2027-02-01 |
| Paystack + Ozow (cards · EFT · wallets) | https://paystack.com/za · dashboard https://dashboard.paystack.com · Ozow https://www.ozow.com | `paystack-agreement.md` | 2027-02-01 |
| Stripe (international cards, diaspora) | https://stripe.com · support https://support.stripe.com · sales https://stripe.com/contact/sales | `stripe-agreement.md` | 2027-02-05 |
| PayPal (diaspora wallet) | https://www.paypal.com/business · developer https://developer.paypal.com · support https://www.paypal.com/smarthelp/home | `paypal-agreement.md` | 2027-02-05 |

**What you bring:** countersigned packs; approved merchant accounts; API
credentials handed per the runbook.
**What lands:** the promotion runbook executes per rail (each step a dated
artefact); captures move from sandbox rails to production rails.

---

## 5. G4 — core-8 hiring

**Our side (done):** role definitions live in the Venture Blueprint (view 40,
operating organization); the on-call rotation is LIVE (16 weeks, opposite-market
pairing, founder P1 pager — `oncall-live-2026-11-22.md`) and carries ops until
the hires land.

| Action | URL |
|---|---|
| LinkedIn Jobs (post the eight roles) | https://www.linkedin.com/jobs/ |
| Careers24 (ZA) | https://www.careers24.com |
| Pnet (ZA) | https://www.pnet.co.za |
| Indeed ZA | https://za.indeed.com |

**What you bring:** the eight offers (2× country ops leads · platform
engineers · finance ops · support — per view 40).
**What lands:** dated hires → the on-call rotation expands from the founder
pager to staffed shifts; G4 closes.

---

## 6. G8 — financial baseline lock (Dec 22–28) + investor pack

**Our side (done):** the baseline export pack is staged with an arming
verification already GREEN (`platform/ops/baseline/baseline-export-pack.md` +
`snapshot-baseline.ts`; invariants ALL PASS, recon clean). The evidence vault
(25 reports · 8 field reports · 27 load-test JSONs · the drill/recon vaults ·
the exit review) **is** the investor pack's evidence base.

| Action | URL |
|---|---|
| Data-room hosting options | https://www.docsend.com · https://www.notion.so · https://drive.google.com |

**What you bring:** the lock decision inside Dec 22–28 (we run the real
snapshot on command); the investor list.
**What lands:** `baseline-lock-{date}.md` with the executed snapshot → G8's
baseline half closes.

---

## 7. The VERIFY registry V1–V9 — written confirmations

**Our side (done):** the registry is LIVE in the engine
(`GET /api/admin/verify-gates`); every confirmation requires an
evidence-vault reference (`POST /api/admin/verify-gates/{id}/confirm` — 400
without one, Rule R7). What is needed per gate, and where:

| Gate | What the written confirmation must say | Where to get it |
|---|---|---|
| **V1 (first)** | Stripe is (or is not) merchant-of-record for ZA merchants; ZAR settlement; does onboarding run via Paystack? | https://support.stripe.com (ticket, request written reply) · https://stripe.com/global (country coverage) |
| V2 | PayPal receive + withdrawal scope for ZW/ZA principals | https://www.paypal.com/smarthelp/home |
| V3 | Paynow callback guarantees + USD/ZiG currency terms | https://www.paynow.co.zw (support ticket) · https://docs.paynow.co.zw |
| V4 | SIM-swap check APIs — availability + legality per market | Econet https://www.econet.co.zw · NetOne https://www.netone.co.zw · Telecel https://www.telecel.co.zw · MTN ZA https://www.mtn.co.za · Vodacom https://www.vodacom.co.za |
| V5 | The 40-LOI register → signed production contracts (lighthouse organizers first) | The register is live at `GET /api/admin/lois`; contract templates from G1 counsel |
| V6 | Mobile app framework decision (native vs PWA-first) | Google Play Console https://play.google.com/console · Apple Developer https://developer.apple.com/programs/ |
| V7 | Computicket competitive posture (status check) | https://www.computicket.com |
| V8 | TrailBase sync at production scale | https://trailbase.io |
| V9 | Multi-currency FX margin — licensed path | G1 counsel + RBZ licensing https://www.rbz.co.zw |

**What you bring:** each written reply (email/PDF), which we file and then
flip the registry with its reference.
**What lands:** the gate flips CONFIRMED live in the console — one by one,
V1 first.

---

## 8. POS VAT fee-basis — tax counsel confirmation

**Our side (done):** the pinned rule is implemented (POS cash sales itemize
fees per the S8/GAPOS work) and the question for counsel is written in the
G1 bundle.

| Action | URL |
|---|---|
| SARS — VAT (ZA reference) | https://www.sars.gov.za/types-of-tax/vat/ |
| ZIMRA (ZW reference) | https://www.zimra.co.zw |

**What you bring:** the fee-basis question to the Dec 18 counsel session (or a
dedicated tax opinion).
**What lands:** the written opinion → the pinned rule is confirmed or
amended, with a dated report.

---

## 9. Phase 2 pull-forward — open the accounts while engineering runs

These are the owner-side accounts Phase 2 needs. Opening them in parallel is
the pull-forward rule applied to owner-side work:

| Phase 2 need | Where to go |
|---|---|
| **WhatsApp Business Platform** (P2-S1, ordering channel) | https://business.whatsapp.com · API docs https://developers.facebook.com/docs/whatsapp · pricing https://developers.facebook.com/docs/whatsapp/pricing |
| WhatsApp BSP options (if not direct via Meta) | 360dialog https://www.360dialog.io · Twilio https://www.twilio.com/whatsapp · Infobip https://www.infobip.com |
| **USSD short codes** (P2-S1, ZW first) | Econet https://www.econet.co.zw · NetOne https://www.netone.co.zw (aggregator agreements) |
| **KE — M-Pesa Daraja** (P2-S3) | https://developer.safaricom.co.ke (M-Pesa Express / STK push) |
| **NG rails** (P2-S4) | Flutterwave https://flutterwave.com · Paystack NG https://paystack.com/ng |
| **GH — MTN MoMo** (P2-S5) | https://momodeveloper.mtn.com |
| **Public status page** (row 88 disposition) | Statuspage https://www.statuspage.io · Instatus https://www.instatus.com · self-hosted Cachet https://cachethq.io |
| **Native app** (V6 decision, row 80) | Google Play Console https://play.google.com/console · Apple Developer https://developer.apple.com/programs/ |

---

## 10. The filing protocol (how each item closes, R7)

1. **You land the item** (signature / credential / confirmation / hire).
2. **We file the dated artifact** — `platform/ops/reports/{topic}-{date}.md`
   — with the evidence (what was provided, by whom, what it unblocks).
3. **The registry flips live** — VERIFY gates via the confirm endpoint (with
   the artifact as its evidence reference); residuals and G-gates in the
   runway + the console panel.
4. **The console shows it** — the "Owner handoff" panel (Track A console,
   added with this pack) renders this checklist with live links; each item
   moves from OPEN to LANDED as evidence files.

*This pack is the map. The vault stays the record.*
