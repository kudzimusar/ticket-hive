//! Hash-chained signed snapshots — tamper-evident state replication from
//! venue edge nodes (delayed sync, view 9).

use chrono::{DateTime, Utc};
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use thiserror::Error;

type HmacSha256 = Hmac<Sha256>;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SignedSnapshot {
    pub venue_id: String,
    pub seq: u64,
    /// sha256 of the previous snapshot's state digest — the chain link.
    pub prev_hash: String,
    /// sha256 of the projected state payload.
    pub state_digest: String,
    pub created_at: DateTime<Utc>,
    /// HMAC-SHA256(venue key, venue|seq|prev_hash|state_digest).
    pub signature: String,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum ChainError {
    #[error("snapshot chain link broken at seq {0}")]
    OutOfOrder(u64),
    #[error("snapshot signature invalid at seq {0}")]
    SignatureInvalid(u64),
    #[error("snapshot chain tampered at seq {0}")]
    Tampered(u64),
}

pub struct SnapshotChain {
    pub venue_id: String,
    snapshots: Vec<SignedSnapshot>,
}

impl SnapshotChain {
    pub fn new(venue_id: String, signer_key: &[u8]) -> Self {
        // genesis snapshot
        let genesis_digest = hex::encode(Sha256::digest(format!("{venue_id}|genesis").as_bytes()));
        let mut chain = Self {
            venue_id: venue_id.clone(),
            snapshots: Vec::new(),
        };
        let genesis = chain.build_snapshot(0, String::new(), genesis_digest, signer_key);
        chain.snapshots.push(genesis);
        chain
    }

    fn build_snapshot(
        &self,
        seq: u64,
        prev_hash: String,
        state_digest: String,
        signer_key: &[u8],
    ) -> SignedSnapshot {
        let created_at = Utc::now();
        let mut mac = HmacSha256::new_from_slice(signer_key).expect("hmac key");
        mac.update(format!("{}|{seq}|{prev_hash}|{state_digest}", self.venue_id).as_bytes());
        SignedSnapshot {
            venue_id: self.venue_id.clone(),
            seq,
            prev_hash,
            state_digest,
            created_at,
            signature: hex::encode(mac.finalize().into_bytes()),
        }
    }

    /// Append a projected-state payload as the next snapshot.
    pub fn append(&mut self, state_payload: &str, signer_key: &[u8]) -> SignedSnapshot {
        let state_digest = hex::encode(Sha256::digest(state_payload.as_bytes()));
        let prev_hash = self
            .snapshots
            .last()
            .map(|s| s.state_digest.clone())
            .unwrap_or_default();
        let seq = self.snapshots.len() as u64;
        let snapshot = self.build_snapshot(seq, prev_hash, state_digest, signer_key);
        self.snapshots.push(snapshot.clone());
        snapshot
    }

    /// Verify the full chain: ordering, links, and every signature.
    pub fn verify_chain(&self, signer_key: &[u8]) -> Result<(), ChainError> {
        for window in self.snapshots.windows(2) {
            let (prev, next) = (&window[0], &window[1]);
            if next.seq != prev.seq + 1 {
                return Err(ChainError::OutOfOrder(next.seq));
            }
            if next.prev_hash != prev.state_digest {
                return Err(ChainError::Tampered(next.seq));
            }
        }
        for snapshot in &self.snapshots {
            let mut mac = HmacSha256::new_from_slice(signer_key).expect("hmac key");
            mac.update(
                format!(
                    "{}|{}|{}|{}",
                    snapshot.venue_id, snapshot.seq, snapshot.prev_hash, snapshot.state_digest
                )
                .as_bytes(),
            );
            let expected = hex::encode(mac.finalize().into_bytes());
            if expected != snapshot.signature {
                return Err(ChainError::SignatureInvalid(snapshot.seq));
            }
        }
        Ok(())
    }

    pub fn len(&self) -> usize {
        self.snapshots.len()
    }

    pub fn is_empty(&self) -> bool {
        self.snapshots.is_empty()
    }

    pub fn snapshot_at(&self, seq: u64) -> Option<&SignedSnapshot> {
        self.snapshots.get(seq as usize)
    }

    /// Test-only tamper: rewrite a middle snapshot's state digest the way a
    /// compromised node would.
    #[cfg(test)]
    fn tamper_digest(&mut self, seq: u64, digest: String) {
        if let Some(s) = self.snapshots.get_mut(seq as usize) {
            s.state_digest = digest;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn healthy_chain_verifies() {
        let mut chain = SnapshotChain::new("venue-hre-01".into(), b"venue-key");
        for i in 0..5 {
            chain.append(&format!("sales projection v{i}"), b"venue-key");
        }
        assert!(chain.verify_chain(b"venue-key").is_ok());
        assert_eq!(chain.len(), 6); // genesis + 5
    }

    #[test]
    fn mutated_snapshot_detected() {
        let mut chain = SnapshotChain::new("venue-hre-01".into(), b"venue-key");
        for i in 0..4 {
            chain.append(&format!("state {i}"), b"venue-key");
        }
        assert!(chain.verify_chain(b"venue-key").is_ok());
        // tamper a middle snapshot's digest — the chain link breaks
        chain.tamper_digest(2, hex::encode(Sha256::digest(b"evil state")));
        assert!(matches!(
            chain.verify_chain(b"venue-key"),
            Err(ChainError::Tampered(_)) | Err(ChainError::SignatureInvalid(_))
        ));
    }

    #[test]
    fn wrong_signing_key_detected() {
        let mut forged = SnapshotChain::new("venue-hre-01".into(), b"WRONG-KEY");
        forged.append("state 1", b"WRONG-KEY");
        assert!(matches!(
            forged.verify_chain(b"venue-key"),
            Err(ChainError::SignatureInvalid(_)) | Err(ChainError::Tampered(_))
        ));
    }
}
