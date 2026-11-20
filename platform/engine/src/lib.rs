//! # TicketHive on-sale engine (master plan view 9)
//!
//! The on-sale engine owns the fan-facing transaction path: atomic inventory
//! holds, a bounded virtual waiting room, TTL reclaim, all-in pricing and the
//! one fan-journey order state machine shared by **every** channel (PWA,
//! WhatsApp/USSD, box office, native apps — master plan view 12).
//!
//! Sprint S3 scope (master plan view 14): atomic holds, virtual waiting room,
//! TTL reclaim, all-in pricing and per-token purchase limits.
//!
//! ## Control split (Rule R3)
//!
//! The engine is an *operating* service: inventory counters, hold state and
//! waiting-room admission are projections and transactional outbox inputs.
//! Money only becomes real when the ledger (PostgreSQL, the sole financial
//! authority) records the corresponding economic events — this crate never
//! creates money.
//!
//! ## Money
//!
//! All amounts are [`MinorUnits`] (u64 cents); all timestamps are
//! `chrono::DateTime<Utc>`. `MinorUnits` is defined per crate intentionally —
//! a shared kernel crate is deliberately deferred (master plan view 9
//! packaging).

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

id_newtype!(/// Ticketed event (concert, match, festival) identifier. EventId);
id_newtype!(/// Venue zone identifier. ZoneId);
id_newtype!(/// Price tier identifier within a zone. TierId);
id_newtype!(/// Fan order identifier (view 10 `order_id`). OrderId);
id_newtype!(/// Inventory hold identifier (view 10 `hold_id`). HoldId);
id_newtype!(/// Single successful reservation of seats from a tier. ReservationId);
id_newtype!(/// Fan (purchaser) identifier. FanId);

pub mod hold;
pub mod inventory;
pub mod order;
pub mod pricing;
pub mod waiting_room;

pub use hold::{
    FencingToken, Hold, HoldError, HoldId, HoldManager, HoldState, DEFAULT_HOLD_TTL_SECS,
};
pub use inventory::{
    Ccy, Inventory, InventoryError, MinorUnits, PriceTier, Reservation, TierId, Zone, ZoneId,
};
pub use order::{
    CapturedPayment, Order, OrderEvent, OrderMachine, OrderState, PAYMENT_PENDING_TTL_SECS,
    TransitionError, TransitionNote,
};
pub use pricing::{
    quote, quote_with, FeeContract, Market, PaymentLine, PriceQuote, Rail, RailCost,
};
pub use waiting_room::{PurchaseToken, QueueStats, QueueTicket, QueueToken, WaitingRoom};
