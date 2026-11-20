//! # TicketHive Pass — credential service
//!
//! Master plan view 13. An **original clean-room design-around** (Rule R5:
//! features and ideas are fair game; code, patents, trademarks and
//! proprietary assets are not — third-party marks like SafeTix are never
//! referenced in product). Issuer keys live in KMS/HSM; a patent FTO memo
//! gates release (views 26, 34).
//!
//! - **Credential**: each paid ticket allocates an `admission_right_id`;
//!   short-lived signed display codes rotate from a per-holder seed.
//! - **Validity**: rotation every 30s (30–60s est.) with a defined offline
//!   validity window — a cached pass proves admission for minutes, not
//!   months.
//! - **Revocation**: time-bounded signed revocation snapshots cached in
//!   hardened scanners; revocation latency is a measured release-gate
//!   metric, not an aspiration.

pub mod issuance;
pub mod manifest;
pub mod revocation;
pub mod rotation;

pub use issuance::{AdmissionRight, IssueError, PaidOrder, RightStatus};
pub use manifest::{sign_manifest, verify_manifest, ManifestError, SignedAdmissionManifest};
pub use revocation::{
    is_revoked, issue_snapshot, verify_snapshot, RevocationError, RevocationList,
};
pub use rotation::{
    display_code, offline_expires_at, verify_code, OFFLINE_VALIDITY_SECS, ROTATION_WINDOW_SECS,
};
