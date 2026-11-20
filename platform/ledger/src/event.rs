//! REA economic events — the schema is view 10's table, verbatim semantics.
//!
//! Every variant doc-cites its idempotency rule. `event_key()` is the
//! idempotency key the journal dedups on (`ON CONFLICT (event_key) DO
//! NOTHING` in PostgreSQL).

use crate::account::{Currency, Rail};
use crate::posting::Posting;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

pub type EventId = String;
pub type CorrelationId = String;

/// Money in minor units (cents).
pub type MinorUnits = u64;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub enum EconomicEvent {
    /// Dr Inventory.issued → Cr Inventory.available.
    /// Idempotency: order_id fires once; ledger + inventory commit in one
    /// PostgreSQL tx.
    OrderCommitted {
        order_id: String,
        event_id: String,
        fan_id: String,
        lines: Vec<String>,
        correlation_id: CorrelationId,
    },
    /// Dr Inventory.held → Cr Inventory.available.
    /// Idempotency: hold_id unique; single writer per event shard (fencing
    /// token).
    HoldPlaced {
        hold_id: String,
        order_id: String,
        seats: Vec<String>,
        expires_at: DateTime<Utc>,
    },
    /// Dr Inventory.available → Cr Inventory.held.
    /// Idempotency: expiry job enqueues once per hold_id; dedup on replay.
    HoldExpired {
        hold_id: String,
        reason_code: String,
    },
    /// **Memo only — no postings before capture.**
    /// Idempotency: idem_key unique per rail; one live intent per hold.
    PaymentIntentCreated {
        intent_id: String,
        rail: Rail,
        provider_txn_id: String,
        order_id: String,
        amount: MinorUnits,
        ccy: Currency,
        idem_key: String,
    },
    /// Dr RailClearing → Cr Escrow.
    /// Idempotency: provider_txn_id unique; webhook dedup; immutable receipt.
    PaymentCaptured {
        payment_id: String,
        intent_id: String,
        provider_txn_id: String,
        rail: Rail,
        amount: MinorUnits,
        ccy: Currency,
        webhook_receipt_hash: String,
    },
    /// Dr Escrow → Cr PlatformRevenue · PromoterPayable · VenuePayable ·
    /// ArtistPayable · VAT payable · WHT payable · RailClearing (PSP fee).
    /// Idempotency: one split per payment_id; rounding rule pinned per
    /// jurisdiction.
    FeesAndSplitsAccrued {
        payment_id: String,
        gross: MinorUnits,
        fan_fee: MinorUnits,
        client_fee: MinorUnits,
        payments_margin: MinorUnits,
        /// The PSP's own fee (rail cost) from the fan payment line — owed
        /// back to the rail, never promoter or platform money (view 21).
        rail_fee: MinorUnits,
        artist_royalty: MinorUnits,
        venue_fee: MinorUnits,
        wht: MinorUnits,
        vat: MinorUnits,
    },
    /// Dr Escrow → Cr RailClearing (money out).
    /// Idempotency: refund_id unique; Σ refunds ≤ captured; wallet-credit
    /// default.
    RefundIssued {
        refund_id: String,
        payment_id: String,
        amount: MinorUnits,
        reason: String,
    },
    /// Dr party payable → Cr SafeguardedBank.
    /// Idempotency: payout_id + dual-control approval; retries safe.
    PayoutExecuted {
        payout_id: String,
        payee: String,
        account_ref: String,
        amount: MinorUnits,
        ccy: Currency,
        approver_a: String,
        approver_b: String,
    },
    /// Dr Money.ccy B → Cr Money.ccy A (+ transparent FX margin event).
    /// Idempotency: fx_id unique; booked-rate snapshot hashed.
    FxConversion {
        fx_id: String,
        pair: String,
        booked_rate: String,
        amount: MinorUnits,
        rate_hash: String,
    },
    /// Dr Escrow → Cr Available balance.
    /// Idempotency: each milestone fires once per event (on-sale close,
    /// event day, +48h).
    EscrowMovement {
        escrow_tx_id: String,
        event_id: String,
        milestone: String,
        amount: MinorUnits,
    },
    /// Own event family with reason codes; **two approvers (dual control)**
    /// — the anti-fraud control for the ledger.
    ManualAdjustment {
        adjustment_id: String,
        reason_code: String,
        approver_a: String,
        approver_b: String,
        note: String,
    },
}

impl EconomicEvent {
    /// The idempotency key — "fires once" per view 10.
    pub fn event_key(&self) -> String {
        match self {
            EconomicEvent::OrderCommitted { order_id, .. } => format!("order_committed:{order_id}"),
            EconomicEvent::HoldPlaced { hold_id, .. } => format!("hold_placed:{hold_id}"),
            EconomicEvent::HoldExpired { hold_id, .. } => format!("hold_expired:{hold_id}"),
            EconomicEvent::PaymentIntentCreated { intent_id, .. } => {
                format!("payment_intent:{intent_id}")
            }
            EconomicEvent::PaymentCaptured { payment_id, .. } => {
                format!("payment_captured:{payment_id}")
            }
            EconomicEvent::FeesAndSplitsAccrued { payment_id, .. } => {
                format!("splits:{payment_id}")
            }
            EconomicEvent::RefundIssued { refund_id, .. } => format!("refund:{refund_id}"),
            EconomicEvent::PayoutExecuted { payout_id, .. } => format!("payout:{payout_id}"),
            EconomicEvent::FxConversion { fx_id, .. } => format!("fx:{fx_id}"),
            EconomicEvent::EscrowMovement { escrow_tx_id, .. } => {
                format!("escrow_move:{escrow_tx_id}")
            }
            EconomicEvent::ManualAdjustment { adjustment_id, .. } => {
                format!("manual_adj:{adjustment_id}")
            }
        }
    }

    /// Posting templates per view 10's Dr→Cr column (splits delegate to
    /// `splits::allocate`).
    pub fn postings(&self) -> Vec<Posting> {
        use crate::account::Account::*;
        match self {
            EconomicEvent::OrderCommitted { .. } => vec![
                Posting::dr(InventoryIssued, 1),
                Posting::cr(InventoryAvailable, 1),
            ],
            EconomicEvent::HoldPlaced { seats, .. } => {
                let qty = seats.len() as u64;
                vec![
                    Posting::dr(InventoryHeld, qty),
                    Posting::cr(InventoryAvailable, qty),
                ]
            }
            EconomicEvent::HoldExpired { .. } => vec![
                Posting::dr(InventoryAvailable, 1),
                Posting::cr(InventoryHeld, 1),
            ],
            EconomicEvent::PaymentIntentCreated { .. } => Vec::new(), // memo only — no postings before capture
            EconomicEvent::PaymentCaptured {
                rail, amount, ccy, ..
            } => vec![
                Posting::dr(
                    RailClearing {
                        rail: *rail,
                        ccy: ccy.clone(),
                    },
                    *amount,
                ),
                Posting::cr(Escrow, *amount),
            ],
            EconomicEvent::FeesAndSplitsAccrued {
                gross,
                fan_fee,
                client_fee,
                payments_margin,
                rail_fee,
                artist_royalty,
                venue_fee,
                wht,
                vat,
                ..
            } => crate::splits::allocate(SplitInputs {
                gross: *gross,
                fan_fee: *fan_fee,
                client_fee: *client_fee,
                payments_margin: *payments_margin,
                rail_fee: *rail_fee,
                artist_royalty: *artist_royalty,
                venue_fee: *venue_fee,
                wht: *wht,
                vat: *vat,
            }),
            EconomicEvent::RefundIssued { amount, .. } => vec![
                Posting::dr(Escrow, *amount),
                Posting::cr(SafeguardedBank, *amount), // wallet-credit default (view 10)
            ],
            EconomicEvent::PayoutExecuted { amount, .. } => vec![
                // Phase 0: payout postings are not yet currency-scoped (the
                // safeguarded-bank account is single-currency in this model).
                Posting::dr(PromoterPayable, *amount),
                Posting::cr(SafeguardedBank, *amount),
            ],
            EconomicEvent::FxConversion { amount, .. } => vec![
                Posting::dr(Money { ccy: Currency::Zar }, *amount),
                Posting::cr(Money { ccy: Currency::Usd }, *amount),
            ],
            EconomicEvent::EscrowMovement { amount, .. } => vec![
                Posting::dr(Escrow, *amount),
                Posting::cr(SafeguardedBank, *amount),
            ],
            EconomicEvent::ManualAdjustment { .. } => Vec::new(), // postings defined per adjustment policy — dual control gate
        }
    }

    pub fn new_id(prefix: &str) -> String {
        format!("{prefix}_{}", Uuid::new_v4().simple())
    }
}

/// Inputs for the ALLOCATE split (view 11).
#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct SplitInputs {
    pub gross: MinorUnits,
    pub fan_fee: MinorUnits,
    pub client_fee: MinorUnits,
    pub payments_margin: MinorUnits,
    /// PSP rail fee from the fan payment line — credited back to the rail.
    pub rail_fee: MinorUnits,
    pub artist_royalty: MinorUnits,
    pub venue_fee: MinorUnits,
    pub wht: MinorUnits,
    pub vat: MinorUnits,
}
