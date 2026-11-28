//! # TicketHive REA ledger — the economic event schema
//!
//! Master plan view 10. The PostgreSQL ledger is the **sole financial
//! authority** (Rule R3): every financial posting commits only here.
//! TrailBase/SQLite nodes hold projections and the transactional outbox —
//! no SQLite node can create a posting.
//!
//! Events are immutable facts: reversals and adjustments append compensating
//! events — economic history is never edited or deleted, so journal replay
//! reproduces every balance and is the audit trail by construction. Manual
//! adjustments are their own event family with reason codes and require two
//! approvers (dual control) — the anti-fraud control for the ledger.

pub mod account;
pub mod event;
pub mod journal;
pub mod posting;
pub mod splits;

pub use account::{Account, Rail};
pub use event::{CorrelationId, EconomicEvent, EventId};
pub use journal::{ApprovalVerifier, Balance, InMemoryJournal, Journal, JournalError, PgJournal};
pub use posting::{balanced, Posting};
pub use splits::{allocate, EventContract};
