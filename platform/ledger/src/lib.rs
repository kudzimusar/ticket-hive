//! # TicketHive REA ledger (master plan view 10)
//!
//! The economic event schema and double-entry posting rules for the
//! PostgreSQL ledger — the **sole financial authority** (Rule R3). TrailBase /
//! SQLite nodes hold operating projections and transactional outboxes; they
//! never independently create money.
//!
//! Core properties:
//!
//! - Events are **immutable facts**: once appended, an economic event is
//!   never edited or deleted — corrections are compensating events.
//! - **Journal replay reproduces every balance**: the append-only journal is
//!   the source of truth for every payable, escrow position and revenue line.
//! - Every event's postings **sum to zero** (master plan view 16).
//! - **Manual adjustments are their own event family** with reason codes and
//!   **two distinct approvers** — an adjustment never rewrites history.
//!
//! Money is [`MinorUnits`] (u64 cents); timestamps are
//! `chrono::DateTime<Utc>`. `MinorUnits` is defined per crate intentionally
//! (master plan view 9 packaging).

/// Declares a UUID-backed domain identifier newtype with serde + `Display`.
macro_rules! id_newtype {
    ($(#[$doc:meta])* $name:ident) => {
        $(#[$doc])*
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
        pub struct $name(pub ::uuid::Uuid);

        impl ::std::fmt::Display for $name {
            fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
                write!(f, "{}", self.0)
            }
        }
    };
}

id_newtype!(/// Ticketed event (concert, match, festival) identifier — the show, not a ledger row. EventId);
id_newtype!(/// Fan order identifier (view 10 `order_id`). OrderId);
id_newtype!(/// Inventory hold identifier (view 10 `hold_id`). HoldId);
id_newtype!(/// Purchasing fan identifier. FanId);
id_newtype!(/// Captured payment identifier (view 10 `payment_id`). PaymentId);
id_newtype!(/// PSP payment intent identifier (view 10 `intent_id`). IntentId);
id_newtype!(/// Refund identifier (view 10 `refund_id`). RefundId);
id_newtype!(/// Payout identifier (view 10 `payout_id`). PayoutId);
id_newtype!(/// FX conversion identifier (view 10 `fx_id`). FxId);
id_newtype!(/// Escrow movement identifier (view 10 `escrow_tx_id`). EscrowTxId);
id_newtype!(/// Manual adjustment identifier. AdjustmentId);
id_newtype!(/// Seat identifier; GA holds carry one synthetic slot per unit. SeatId);
id_newtype!(/// Dual-control approver (staff principal). ApproverId);
id_newtype!(/// Correlation id threading a fan journey across events (view 10). CorrelationId);

pub mod account;
pub mod event;
pub mod journal;
pub mod posting;
pub mod splits;

pub use account::{Account, AccountClass, AccountParseError, Ccy, Rail};
pub use event::{
    AdjustmentId, ApproverId, CorrelationId, DualControl, EconomicEvent, EscrowMilestone,
    EscrowMovementPayload, EscrowTxId, EventId, EventKey, EventValidationError, FanId,
    FeesAndSplitsAccruedPayload, FxConversionPayload, FxId, FxPair, HoldExpiredPayload, HoldId,
    HoldPlacedPayload, IdemKey, IntentId, ManualAdjustmentPayload, OrderCommittedPayload, OrderId,
    OrderLine, PaymentCapturedPayload, PaymentId, PaymentIntentCreatedPayload, Payee,
    PayoutExecutedPayload, PayoutId, ProviderTxnId, ReasonCode, RefundId, RefundIssuedPayload,
    RefundReason, SeatId, SplitLine, TierRef,
};
pub use journal::{Balance, InMemoryJournal, Journal, JournalError, JournalSeq, PgJournal};
pub use posting::{balanced, postings_for, MinorUnits, Posting, PostingError};
pub use splits::{allocate, EventContract, SplitsError};
