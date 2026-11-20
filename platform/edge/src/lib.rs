//! # Venue edge — signed snapshots & delayed sync
//!
//! Master plan view 9: venue TrailBase/SQLite edge nodes are **operating
//! projections, not authority** (Rule R3). Signed snapshots and delayed
//! sync; scanner/POS sync contracts per view 13: causal upload on connect,
//! duplicate-conflict classification, exception manager review.

pub mod snapshot;
pub mod sync;

pub use snapshot::{SignedSnapshot, SnapshotChain, ChainError};
pub use sync::{ScanRecord, ScanResult, SyncOutcome, SyncQueue};
