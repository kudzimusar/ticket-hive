//! Economic event schema (master plan view 10, matched exactly).
//!
//! Every variant is an immutable fact carrying its view 10 payload keys plus
//! a correlation id and occurrence time. Each variant's doc comment states
//! its idempotency rule; the journal enforces them via the derived
//! [`EventKey`] with `ON CONFLICT DO NOTHING` semantics (dedup on replay).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::account::{Account, Ccy, Rail};
use crate::posting::{MinorUnits, Posting};
use crate::{
    AdjustmentId, ApproverId, CorrelationId, EventId, FanId, FxId, HoldId, IntentId, OrderId,
    PayoutId, PaymentId, RefundId, SeatId, EscrowTxId,
};

/// PSP idempotency key (view 10 `idem_key`): one live intent per hold, same
/// key returns the same intent.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct IdemKey(pub String);

/// Provider-side transaction reference.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct ProviderTxnId(pub String);

/// Manual-adjustment reason code (view 10: reason codes + two approvers).
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct ReasonCode(pub String);

/// Journal idempotency key derived per event kind (view 10).
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct EventKey(pub String);

/// One order line (view 10 `lines[]`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OrderLine {
    /// Tier purchased.
    pub tier_id: TierRef,
    /// Quantity on this line.
    pub qty: u32,
    /// Face value per unit, minor units.
    pub unit_price: MinorUnits,
}

/// Tier reference on an order line (UUID string, kept opaque at this
/// boundary).
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct TierRef(pub String);

/// One credit leg of a fee/split accrual (view 10 `split lines`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SplitLine {
    /// Credited account.
    pub account: Account,
    /// Amount credited, minor units.
    pub amount: MinorUnits,
}

/// FX pair of a conversion.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct FxPair {
    /// Currency sold.
    pub base: Ccy,
    /// Currency bought.
    pub quote: Ccy,
}

/// Dual-control evidence (two distinct approvers, view 10).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct DualControl {
    /// First approver.
    pub approver_one: ApproverId,
    /// Second approver (must differ from the first).
    pub approver_two: ApproverId,
}

impl DualControl {
    /// True when two *distinct* approvers are present (view 10 rule).
    pub fn is_valid(&self) -> bool {
        self.approver_one != self.approver_two
    }
}

/// Payee of a payout.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Payee {
    /// Event promoter.
    Promoter,
    /// Venue operator.
    Venue,
    /// Performing artist.
    Artist,
}

/// Refund reason (view 10 `reason`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum RefundReason {
    /// Fan-initiated refund.
    CustomerRequest,
    /// Event cancelled or postponed.
    EventCancelled,
    /// Duplicate charge.
    DuplicateCharge,
    /// Confirmed fraud.
    Fraud,
    /// Service failure (e.g. rail timeout after capture).
    ServiceFailure,
}

/// Escrow milestone (view 10 `milestone`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum EscrowMilestone {
    /// PSP settlement proceeds received into the safeguarded account.
    SettlementReceived,
    /// Client money released from the escrow claim at a milestone.
    MilestoneReleased,
}

/// Validation failures for economic events.
#[derive(Debug, Error)]
pub enum EventValidationError {
    /// Manual adjustments need a non-empty reason code.
    #[error("manual adjustment requires a reason code")]
    MissingReasonCode,
    /// Manual adjustments require two distinct approvers.
    #[error("manual adjustment requires two distinct approvers")]
    TwoDistinctApproversRequired,
    /// Amounts must be positive.
    #[error("amount must be positive, got {amount}")]
    NonPositiveAmount {
        /// Offending amount.
        amount: u64,
    },
    /// The captured gross must equal the quote itemization.
    #[error("gross {gross} != face {face} + fan fee {fan_fee} + payment line {payment_line} + vat {vat}")]
    GrossMismatch {
        /// Recorded gross.
        gross: u64,
        /// Face value.
        face: u64,
        /// Fan fee.
        fan_fee: u64,
        /// Payments line.
        payment_line: u64,
        /// VAT.
        vat: u64,
    },
    /// Split lines must cover the gross exactly.
    #[error("split lines sum to {lines} but gross is {gross}")]
    SplitLinesMismatch {
        /// Sum of split lines.
        lines: u128,
        /// Recorded gross.
        gross: u64,
    },
}

/// The economic event family (master plan view 10, matched exactly).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum EconomicEvent {
    /// Order committed: inventory issued to a paid order.
    OrderCommitted(Box<OrderCommittedPayload>),
    /// Seats placed under hold.
    HoldPlaced(Box<HoldPlacedPayload>),
    /// Hold TTL elapsed; seats reclaimed.
    HoldExpired(Box<HoldExpiredPayload>),
    /// PSP payment intent created.
    PaymentIntentCreated(Box<PaymentIntentCreatedPayload>),
    /// PSP payment captured against a verified webhook.
    PaymentCaptured(Box<PaymentCapturedPayload>),
    /// Fees and splits accrued on a captured payment.
    FeesAndSplitsAccrued(Box<FeesAndSplitsAccruedPayload>),
    /// Refund issued against a captured payment.
    RefundIssued(Box<RefundIssuedPayload>),
    /// Payout executed to a payee.
    PayoutExecuted(Box<PayoutExecutedPayload>),
    /// FX conversion between settlement currencies.
    FxConversion(Box<FxConversionPayload>),
    /// Client-money escrow movement at a milestone.
    EscrowMovement(Box<EscrowMovementPayload>),
    /// Manual adjustment (its own event family; never rewrites history).
    ManualAdjustment(Box<ManualAdjustmentPayload>),
}

/// `OrderCommitted` payload (view 10: order_id, event_id, fan_id, lines[],
/// correlation_id).
///
/// Idempotency: exactly one commit per `order_id`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OrderCommittedPayload {
    /// Order identifier.
    pub order_id: OrderId,
    /// Ticketed event.
    pub event_id: EventId,
    /// Purchasing fan.
    pub fan_id: FanId,
    /// Purchased lines.
    pub lines: Vec<OrderLine>,
    /// Correlation id.
    pub correlation_id: CorrelationId,
    /// When the commit occurred.
    pub occurred_at: DateTime<Utc>,
}

/// `HoldPlaced` payload (view 10: hold_id, order_id, seats[], expires_at).
///
/// Idempotency: one placement per `hold_id`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HoldPlacedPayload {
    /// Hold identifier.
    pub hold_id: HoldId,
    /// Owning order.
    pub order_id: OrderId,
    /// Ticketed event.
    pub event_id: EventId,
    /// Seats held (one synthetic slot per GA unit).
    pub seats: Vec<SeatId>,
    /// Absolute expiry.
    pub expires_at: DateTime<Utc>,
    /// Correlation id.
    pub correlation_id: CorrelationId,
    /// When the hold was placed.
    pub occurred_at: DateTime<Utc>,
}

/// `HoldExpired` payload (view 10: hold_id, order_id, seats[], expires_at).
///
/// Idempotency: the expiry job enqueues **once per hold_id**; the journal
/// dedups on replay, so a replayed sweep never double-reclaims.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HoldExpiredPayload {
    /// Hold identifier.
    pub hold_id: HoldId,
    /// Owning order.
    pub order_id: OrderId,
    /// Seats returned.
    pub seats: Vec<SeatId>,
    /// Expiry that fired.
    pub expires_at: DateTime<Utc>,
    /// Correlation id.
    pub correlation_id: CorrelationId,
    /// When the expiry was recorded.
    pub occurred_at: DateTime<Utc>,
}

/// `PaymentIntentCreated` payload (view 10: intent_id, rail, provider_txn_id,
/// order_id, amount, ccy, idem_key).
///
/// Idempotency: keyed on `idem_key` — a retry with the same key returns the
/// same intent; one live intent per hold; provider_txn_id is unique.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaymentIntentCreatedPayload {
    /// Intent identifier.
    pub intent_id: IntentId,
    /// Rail used.
    pub rail: Rail,
    /// Provider transaction reference (unique).
    pub provider_txn_id: ProviderTxnId,
    /// Owning order.
    pub order_id: OrderId,
    /// Amount of the intent.
    pub amount: MinorUnits,
    /// Currency.
    pub ccy: Ccy,
    /// Idempotency key.
    pub idem_key: IdemKey,
    /// Correlation id.
    pub correlation_id: CorrelationId,
    /// When the intent was created.
    pub occurred_at: DateTime<Utc>,
}

/// `PaymentCaptured` payload (view 10: payment_id, intent_id,
/// webhook_receipt_hash; plus the quote itemization the ledger records as
/// facts and the split engine consumes).
///
/// Idempotency: one capture per `payment_id`; replays are no-op Acks.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaymentCapturedPayload {
    /// Payment identifier.
    pub payment_id: PaymentId,
    /// Intent that captured.
    pub intent_id: IntentId,
    /// Owning order.
    pub order_id: OrderId,
    /// Ticketed event.
    pub event_id: EventId,
    /// Rail used.
    pub rail: Rail,
    /// Currency.
    pub ccy: Ccy,
    /// Gross captured (all-in total).
    pub gross: MinorUnits,
    /// Face value component.
    pub face: MinorUnits,
    /// Fan fee component.
    pub fan_fee: MinorUnits,
    /// Client fee component (promoter-paid).
    pub client_fee: MinorUnits,
    /// Payments line (rail fee + margin).
    pub payment_line: MinorUnits,
    /// VAT on fee lines (ZA only).
    pub vat: MinorUnits,
    /// Immutable webhook receipt hash.
    pub webhook_receipt_hash: String,
    /// Correlation id.
    pub correlation_id: CorrelationId,
    /// When the capture was recorded.
    pub occurred_at: DateTime<Utc>,
}

/// `FeesAndSplitsAccrued` payload (view 10: split lines).
///
/// Idempotency: accrual runs **exactly once per payment_id**; the lines must
/// cover the gross exactly.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FeesAndSplitsAccruedPayload {
    /// Payment being accrued.
    pub payment_id: PaymentId,
    /// Owning order.
    pub order_id: OrderId,
    /// Ticketed event.
    pub event_id: EventId,
    /// Currency.
    pub ccy: Ccy,
    /// Gross split (Escrow debit).
    pub gross: MinorUnits,
    /// Credit legs produced by the ALLOCATE split rule.
    pub lines: Vec<SplitLine>,
    /// Correlation id.
    pub correlation_id: CorrelationId,
    /// When the accrual was recorded.
    pub occurred_at: DateTime<Utc>,
}

/// `RefundIssued` payload (view 10: refund_id, payment_id, amount, reason;
/// plus rail/ccy needed by the posting template).
///
/// Idempotency: one event per `refund_id`; the journal enforces
/// **Σ refunds ≤ captured** per payment.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RefundIssuedPayload {
    /// Refund identifier.
    pub refund_id: RefundId,
    /// Payment being refunded.
    pub payment_id: PaymentId,
    /// Owning order.
    pub order_id: OrderId,
    /// Rail of the original payment.
    pub rail: Rail,
    /// Currency.
    pub ccy: Ccy,
    /// Refund amount (full or partial).
    pub amount: MinorUnits,
    /// Refund reason.
    pub reason: RefundReason,
    /// Correlation id.
    pub correlation_id: CorrelationId,
    /// When the refund was issued.
    pub occurred_at: DateTime<Utc>,
}

/// `PayoutExecuted` payload (view 10: payout_id, payee, account_ref, amount,
/// ccy, dual_control).
///
/// Idempotency: one payout event per `payout_id`; payouts require dual
/// control (two distinct approvers).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PayoutExecutedPayload {
    /// Payout identifier.
    pub payout_id: PayoutId,
    /// Payee.
    pub payee: Payee,
    /// Payable account being debited.
    pub account_ref: Account,
    /// Amount paid out.
    pub amount: MinorUnits,
    /// Currency.
    pub ccy: Ccy,
    /// Dual-control evidence.
    pub dual_control: DualControl,
    /// Correlation id.
    pub correlation_id: CorrelationId,
    /// When the payout executed.
    pub occurred_at: DateTime<Utc>,
}

/// `FxConversion` payload (view 10: fx_id, pair, booked_rate, amount,
/// hashed rate snapshot).
///
/// Idempotency: one conversion per `fx_id`; the rate snapshot hash pins the
/// source document used at booking time.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FxConversionPayload {
    /// Conversion identifier.
    pub fx_id: FxId,
    /// Currency pair (base sold, quote bought).
    pub pair: FxPair,
    /// Booked rate scaled by 1000 (e.g. 18.25 ZAR/USD → 18_250).
    pub booked_rate_milli: u64,
    /// Amount of base currency converted.
    pub amount_base: MinorUnits,
    /// Amount of quote currency received.
    pub amount_quote: MinorUnits,
    /// SHA-256 hash of the rate snapshot the rate was booked from.
    pub rate_snapshot_hash: String,
    /// Correlation id.
    pub correlation_id: CorrelationId,
    /// When the conversion was booked.
    pub occurred_at: DateTime<Utc>,
}

/// `EscrowMovement` payload (view 10: escrow_tx_id, event_id, milestone;
/// plus the rail needed by the settlement posting template).
///
/// Idempotency: one movement per `escrow_tx_id`; movements mirror the
/// client-money custody lifecycle (view 16 safeguarding).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EscrowMovementPayload {
    /// Movement identifier.
    pub escrow_tx_id: EscrowTxId,
    /// Ticketed event the escrow belongs to.
    pub event_id: EventId,
    /// Rail that settled (settlement milestones).
    pub rail: Rail,
    /// Milestone reached.
    pub milestone: EscrowMilestone,
    /// Amount moved.
    pub amount: MinorUnits,
    /// Currency.
    pub ccy: Ccy,
    /// Correlation id.
    pub correlation_id: CorrelationId,
    /// When the movement was recorded.
    pub occurred_at: DateTime<Utc>,
}

/// `ManualAdjustment` payload (view 10: reason_code + two approver ids).
///
/// Idempotency: one adjustment per `adjustment_id`. Adjustments are their own
/// event family with reason codes and **two distinct approvers**; they only
/// ever append compensating entries — history is never edited.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ManualAdjustmentPayload {
    /// Adjustment identifier.
    pub adjustment_id: AdjustmentId,
    /// Reason code.
    pub reason_code: ReasonCode,
    /// First approver.
    pub approver_one: ApproverId,
    /// Second approver (must differ from the first).
    pub approver_two: ApproverId,
    /// Human narration for the audit trail.
    pub narration: String,
    /// The balanced compensating postings.
    pub postings: Vec<Posting>,
    /// Correlation id.
    pub correlation_id: CorrelationId,
    /// When the adjustment was recorded.
    pub occurred_at: DateTime<Utc>,
}

impl EconomicEvent {
    /// Stable kind tag stored in the journal's `kind` column.
    pub fn kind_str(&self) -> &'static str {
        match self {
            EconomicEvent::OrderCommitted(_) => "order_committed",
            EconomicEvent::HoldPlaced(_) => "hold_placed",
            EconomicEvent::HoldExpired(_) => "hold_expired",
            EconomicEvent::PaymentIntentCreated(_) => "payment_intent_created",
            EconomicEvent::PaymentCaptured(_) => "payment_captured",
            EconomicEvent::FeesAndSplitsAccrued(_) => "fees_and_splits_accrued",
            EconomicEvent::RefundIssued(_) => "refund_issued",
            EconomicEvent::PayoutExecuted(_) => "payout_executed",
            EconomicEvent::FxConversion(_) => "fx_conversion",
            EconomicEvent::EscrowMovement(_) => "escrow_movement",
            EconomicEvent::ManualAdjustment(_) => "manual_adjustment",
        }
    }

    /// Journal idempotency key, per the view 10 rule of each kind.
    pub fn event_key(&self) -> EventKey {
        let key = match self {
            EconomicEvent::OrderCommitted(p) => format!("order_committed:{}", p.order_id),
            EconomicEvent::HoldPlaced(p) => format!("hold_placed:{}", p.hold_id),
            EconomicEvent::HoldExpired(p) => format!("hold_expired:{}", p.hold_id),
            EconomicEvent::PaymentIntentCreated(p) => {
                format!("payment_intent_created:{}", p.idem_key.0)
            }
            EconomicEvent::PaymentCaptured(p) => format!("payment_captured:{}", p.payment_id),
            EconomicEvent::FeesAndSplitsAccrued(p) => {
                format!("fees_and_splits_accrued:{}", p.payment_id)
            }
            EconomicEvent::RefundIssued(p) => format!("refund_issued:{}", p.refund_id),
            EconomicEvent::PayoutExecuted(p) => format!("payout_executed:{}", p.payout_id),
            EconomicEvent::FxConversion(p) => format!("fx_conversion:{}", p.fx_id),
            EconomicEvent::EscrowMovement(p) => format!("escrow_movement:{}", p.escrow_tx_id),
            EconomicEvent::ManualAdjustment(p) => format!("manual_adjustment:{}", p.adjustment_id),
        };
        EventKey(key)
    }

    /// Occurrence time of the event.
    pub fn occurred_at(&self) -> DateTime<Utc> {
        match self {
            EconomicEvent::OrderCommitted(p)
            | EconomicEvent::HoldPlaced(p)
            | EconomicEvent::HoldExpired(p)
            | EconomicEvent::PaymentIntentCreated(p)
            | EconomicEvent::PaymentCaptured(p)
            | EconomicEvent::FeesAndSplitsAccrued(p)
            | EconomicEvent::RefundIssued(p)
            | EconomicEvent::PayoutExecuted(p)
            | EconomicEvent::FxConversion(p)
            | EconomicEvent::EscrowMovement(p)
            | EconomicEvent::ManualAdjustment(p) => p.occurred_at,
        }
    }

    /// Domain validation enforced by the journal before append.
    pub fn validate(&self) -> Result<(), EventValidationError> {
        match self {
            EconomicEvent::ManualAdjustment(p) => {
                if p.reason_code.0.trim().is_empty() {
                    return Err(EventValidationError::MissingReasonCode);
                }
                if !p.dual_control().is_valid() {
                    return Err(EventValidationError::TwoDistinctApproversRequired);
                }
                Ok(())
            }
            EconomicEvent::PaymentCaptured(p) => {
                let itemized = (p.face.0 as u128)
                    + p.fan_fee.0 as u128
                    + p.payment_line.0 as u128
                    + p.vat.0 as u128;
                if itemized != p.gross.0 as u128 {
                    return Err(EventValidationError::GrossMismatch {
                        gross: p.gross.0,
                        face: p.face.0,
                        fan_fee: p.fan_fee.0,
                        payment_line: p.payment_line.0,
                        vat: p.vat.0,
                    });
                }
                Ok(())
            }
            EconomicEvent::FeesAndSplitsAccrued(p) => {
                let sum: u128 = p.lines.iter().map(|l| l.amount.0 as u128).sum();
                if sum != p.gross.0 as u128 {
                    return Err(EventValidationError::SplitLinesMismatch {
                        lines: sum,
                        gross: p.gross.0,
                    });
                }
                Ok(())
            }
            EconomicEvent::RefundIssued(p) => {
                if p.amount.0 == 0 {
                    return Err(EventValidationError::NonPositiveAmount { amount: 0 });
                }
                Ok(())
            }
            _ => Ok(()),
        }
    }
}

impl ManualAdjustmentPayload {
    /// Dual-control view of the two approvers.
    pub fn dual_control(&self) -> DualControl {
        DualControl {
            approver_one: self.approver_one,
            approver_two: self.approver_two,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ApproverId;

    fn approver(n: u8) -> ApproverId {
        ApproverId(uuid::Uuid::new_v4())
    }

    #[test]
    fn manual_adjustment_requires_two_distinct_approvers() {
        let one = approver(1);
        let mut payload = ManualAdjustmentPayload {
            adjustment_id: AdjustmentId(uuid::Uuid::new_v4()),
            reason_code: ReasonCode("OPENING_STOCK".into()),
            approver_one: one,
            approver_two: one,
            narration: "same approver twice".into(),
            postings: Vec::new(),
            correlation_id: CorrelationId(uuid::Uuid::new_v4()),
            occurred_at: Utc::now(),
        };
        let event = EconomicEvent::ManualAdjustment(Box::new(payload.clone()));
        assert!(matches!(
            event.validate(),
            Err(EventValidationError::TwoDistinctApproversRequired)
        ));

        payload.approver_two = approver(2);
        let event = EconomicEvent::ManualAdjustment(Box::new(payload));
        assert!(event.validate().is_ok());
    }

    #[test]
    fn manual_adjustment_requires_reason_code() {
        let event = EconomicEvent::ManualAdjustment(Box::new(ManualAdjustmentPayload {
            adjustment_id: AdjustmentId(uuid::Uuid::new_v4()),
            reason_code: ReasonCode("  ".into()),
            approver_one: approver(1),
            approver_two: approver(2),
            narration: String::new(),
            postings: Vec::new(),
            correlation_id: CorrelationId(uuid::Uuid::new_v4()),
            occurred_at: Utc::now(),
        }));
        assert!(matches!(
            event.validate(),
            Err(EventValidationError::MissingReasonCode)
        ));
    }

    #[test]
    fn payment_capture_gross_must_itemize() {
        let event = EconomicEvent::PaymentCaptured(Box::new(PaymentCapturedPayload {
            payment_id: PaymentId(uuid::Uuid::new_v4()),
            intent_id: IntentId(uuid::Uuid::new_v4()),
            order_id: OrderId(uuid::Uuid::new_v4()),
            event_id: EventId(uuid::Uuid::new_v4()),
            rail: Rail::Paystack,
            ccy: Ccy::Zar,
            gross: MinorUnits(100),
            face: MinorUnits(90),
            fan_fee: MinorUnits(8),
            client_fee: MinorUnits(3),
            payment_line: MinorUnits(2),
            vat: MinorUnits(0),
            webhook_receipt_hash: "abc".into(),
            correlation_id: CorrelationId(uuid::Uuid::new_v4()),
            occurred_at: Utc::now(),
        }));
        // 90 + 8 + 2 + 0 = 100 → valid.
        assert!(event.validate().is_ok());

        if let EconomicEvent::PaymentCaptured(p) = &event {
            let mut broken = (**p).clone();
            broken.gross = MinorUnits(101);
            assert!(matches!(
                EconomicEvent::PaymentCaptured(Box::new(broken)).validate(),
                Err(EventValidationError::GrossMismatch { .. })
            ));
        }
    }

    #[test]
    fn event_keys_follow_view10_idempotency_rules() {
        let hold_id = HoldId(uuid::Uuid::new_v4());
        let payload = |hold_id| {
            EconomicEvent::HoldExpired(Box::new(HoldExpiredPayload {
                hold_id,
                order_id: OrderId(uuid::Uuid::new_v4()),
                seats: vec![],
                expires_at: Utc::now(),
                correlation_id: CorrelationId(uuid::Uuid::new_v4()),
                occurred_at: Utc::now(),
            }))
        };
        assert_eq!(payload(hold_id).event_key(), payload(hold_id).event_key());
    }
}
