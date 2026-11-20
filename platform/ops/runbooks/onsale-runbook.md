# Runbook — On-sale window (master plan views 14, 16)

Owner: SRE pod + Core pod · Drill: before every on-sale

## Pre-on-sale checklist

- [ ] Inventory sealed: tier counts verified against the ledger inventory
      accounts (holds ≤ inventory at rest)
- [ ] Waiting room armed: origin capacity set; queue page CDN-served
- [ ] Edge cache warm: event pages + fee tables cached per market
- [ ] PSP live config verified (sandbox→live switch double-checked per rail)
- [ ] Hold TTL sweep healthy: expiry job fires exactly once per hold_id
- [ ] Rollback rehearsed: kill-switch to maintenance queue page

## During the window

- Monitor queue depth vs admitted rate (bounded admission to origin)
- Origin admission rate within capacity; p95 checkout < 1.5s
- PSP latency per rail; webhook dedup counters increasing only via
  genuine retries
- Escalate at: oversell invariant probe non-zero (page immediately),
  queue admission stall > 60s, webhook backlog

## Post-window

- Settlement sheet export (gross − fees − WHT − VAT per event)
- Daily three-way reconciliation job: TicketHive Ledger ↔ PSP reports ↔
  safeguarded bank statement — discrepancy list must be empty
- Escrow milestone events (on-sale close, event day, +48h) append once
- Postmortem within 48h; evidence filed in the vault
