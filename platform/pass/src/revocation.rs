//! Revocation lists — time-bounded signed snapshots cached in hardened
//! scanners (view 13). Revocation latency is a measured release-gate
//! metric, not an aspiration.

use chrono::{DateTime, Utc};
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use thiserror::Error;

type HmacSha256 = Hmac<Sha256>;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RevocationEntry {
    pub right_id: String,
    pub revoked_at: DateTime<Utc>,
    pub reason: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RevocationList {
    pub entries: Vec<RevocationEntry>,
    /// Snapshots are time-bounded: scanners must refresh before expiry.
    pub valid_until: DateTime<Utc>,
    /// HMAC-SHA256 over the canonical serialization (sorted right ids).
    pub snapshot_hash: String,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum RevocationError {
    #[error("revocation snapshot signature invalid")]
    SignatureInvalid,
    #[error("revocation snapshot expired at {0} — scanner must refresh")]
    SnapshotExpired(DateTime<Utc>),
}

fn canonical(entries: &[RevocationEntry]) -> String {
    let mut ids: Vec<&str> = entries.iter().map(|e| e.right_id.as_str()).collect();
    ids.sort();
    let joined = ids.join(",");
    let times: Vec<String> = entries.iter().map(|e| e.revoked_at.to_rfc3339()).collect();
    format!("{joined}|{}", times.join(","))
}

/// Issue a signed, time-bounded revocation snapshot.
pub fn issue_snapshot(
    entries: Vec<RevocationEntry>,
    issuer_key: &[u8],
    valid_until: DateTime<Utc>,
) -> RevocationList {
    let mut mac = HmacSha256::new_from_slice(issuer_key).expect("hmac key");
    mac.update(canonical(&entries).as_bytes());
    RevocationList {
        entries,
        valid_until,
        snapshot_hash: hex::encode(mac.finalize().into_bytes()),
    }
}

/// Verify a snapshot's signature and freshness (scanner side).
pub fn verify_snapshot(
    list: &RevocationList,
    issuer_key: &[u8],
    now: DateTime<Utc>,
) -> Result<(), RevocationError> {
    let mut mac = HmacSha256::new_from_slice(issuer_key).expect("hmac key");
    mac.update(canonical(&list.entries).as_bytes());
    let expected = hex::encode(mac.finalize().into_bytes());
    // constant-time-ish compare: any differing byte (accumulated XOR ≠ 0)
    // invalidates the snapshot. Note `!= 0` on the fold result — `!fold == 0`
    // would bind the negation to the byte value and invert the check.
    if expected.len() != list.snapshot_hash.len()
        || expected
            .bytes()
            .zip(list.snapshot_hash.bytes())
            .fold(0u8, |acc, (a, b)| acc | (a ^ b))
            != 0
    {
        return Err(RevocationError::SignatureInvalid);
    }
    if now >= list.valid_until {
        return Err(RevocationError::SnapshotExpired(list.valid_until));
    }
    Ok(())
}

pub fn is_revoked(list: &RevocationList, right_id: &str) -> bool {
    list.entries.iter().any(|e| e.right_id == right_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snapshot(now: DateTime<Utc>) -> RevocationList {
        issue_snapshot(
            vec![
                RevocationEntry {
                    right_id: "aright_1".into(),
                    revoked_at: now,
                    reason: "chargeback".into(),
                },
                RevocationEntry {
                    right_id: "aright_2".into(),
                    revoked_at: now,
                    reason: "transfer fraud".into(),
                },
            ],
            b"issuer-key",
            now + chrono::Duration::minutes(5),
        )
    }

    #[test]
    fn verify_and_membership() {
        let now = Utc::now();
        let list = snapshot(now);
        assert!(verify_snapshot(&list, b"issuer-key", now).is_ok());
        assert!(is_revoked(&list, "aright_1"));
        assert!(!is_revoked(&list, "aright_999"));
    }

    #[test]
    fn tamper_detected() {
        let now = Utc::now();
        let mut list = snapshot(now);
        list.entries.push(RevocationEntry {
            right_id: "aright_evil".into(),
            revoked_at: now,
            reason: "injected".into(),
        });
        assert_eq!(
            verify_snapshot(&list, b"issuer-key", now),
            Err(RevocationError::SignatureInvalid)
        );
    }

    #[test]
    fn expired_snapshot_rejected() {
        let now = Utc::now();
        let list = snapshot(now);
        let later = now + chrono::Duration::minutes(6);
        assert!(matches!(
            verify_snapshot(&list, b"issuer-key", later),
            Err(RevocationError::SnapshotExpired(_))
        ));
    }
}
