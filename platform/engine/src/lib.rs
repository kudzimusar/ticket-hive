//! # TicketHive on-sale engine
//!
//! Master plan view 9: the on-sale engine owns **atomic holds**,
//! **waiting-room admission**, seat/GA allocation and **all-in pricing**.
//! Sprint S3 scope (view 14): atomic holds, virtual waiting room, TTL
//! reclaim, all-in pricing, per-payment-token purchase limits.
//!
//! Invariants that must hold at all times (view 16 — LOAD/PROPERTY):
//! - **Zero oversell** — holds ≤ inventory, including shard failover.
//! - Hold TTL is 8 minutes (view 12); expiry fires exactly once per hold.
//! - The all-in price is itemized **before** checkout — drip pricing is an
//!   anti-pattern TicketHive rejects (view 12).

pub mod hold;
pub mod inventory;
pub mod order;
pub mod pricing;
pub mod waiting_room;

pub use hold::{FencingToken, Hold, HoldError, HoldId, HoldManager, HOLD_TTL_SECS};
pub use inventory::{Currency, Inventory, InventoryError, MinorUnits, PriceTier, Reservation};
pub use order::{Order, OrderEvent, OrderMachine, OrderState, TransitionAck, TransitionError};
pub use pricing::{Market, PriceQuote, Rail, FAN_FEE_BPS};
pub use waiting_room::{QueueStats, QueueTicket, TicketId, WaitingRoom};
