//! Signed offline admission manifests — cash-gate operations (view 13):
//! "Time-bounded signed venue manifests admit valid passes when
//! disconnected" with serialized float and CIT handling.

use chrono::{DateTime, Utc};
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use std::collections::BTreeMap;
use thiserror::Error;

type HmacSha256 = Hmac<Sha256>;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SignedAdmissionManifest {
    pub venue_id: String,
    pub event_id: String,
    pub valid_from: DateTime<Utc>,
    pub valid_until: DateTime<Utc>,
    pub expected_admissions: u32,
    /// Serialized float start (cash gate: serialized float + CIT handling).
    pub serial_start: u64,
    pub signature: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ManifestFields {
    pub venue_id: String,
    pub event_id: String,
    pub valid_from: DateTime<Utc>,
    pub valid_until: DateTime<Utc>,
    pub expected_admissions: u32,
    pub serial_start: u64,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum ManifestError {
    #[error("manifest signature invalid")]
    SignatureInvalid,
    #[error("manifest outside its validity window")]
    OutsideWindow,
}

/// Canonical JSON with sorted keys (BTreeMap) — deterministic serialization
/// so the signature verifies across nodes.
fn canonical(fields: &ManifestFields) -> String {
    let map: BTreeMap<String, String> = [
        ("venue_id".to_string(), fields.venue_id.clone()),
        ("event_id".to_string(), fields.event_id.clone()),
        ("valid_from".to_string(), fields.valid_from.to_rfc3339()),
        ("valid_until".to_string(), fields.valid_until.to_rfc3339()),
        (
            "expected_admissions".to_string(),
            fields.expected_admissions.to_string(),
        ),
        ("serial_start".to_string(), fields.serial_start.to_string()),
    ]
    .into_iter()
    .collect();
    serde_json::to_string(&map).expect("canonical json")
}

pub fn sign_manifest(fields: ManifestFields, issuer_key: &[u8]) -> SignedAdmissionManifest {
    let mut mac = HmacSha256::new_from_slice(issuer_key).expect("hmac key");
    mac.update(canonical(&fields).as_bytes());
    SignedAdmissionManifest {
        venue_id: fields.venue_id,
        event_id: fields.event_id,
        valid_from: fields.valid_from,
        valid_until: fields.valid_until,
        expected_admissions: fields.expected_admissions,
        serial_start: fields.serial_start,
        signature: hex::encode(mac.finalize().into_bytes()),
    }
}

pub fn verify_manifest(
    manifest: &SignedAdmissionManifest,
    issuer_key: &[u8],
    now: DateTime<Utc>,
) -> Result<(), ManifestError> {
    let fields = ManifestFields {
        venue_id: manifest.venue_id.clone(),
        event_id: manifest.event_id.clone(),
        valid_from: manifest.valid_from,
        valid_until: manifest.valid_until,
        expected_admissions: manifest.expected_admissions,
        serial_start: manifest.serial_start,
    };
    let mut mac = HmacSha256::new_from_slice(issuer_key).expect("hmac key");
    mac.update(canonical(&fields).as_bytes());
    let expected = hex::encode(mac.finalize().into_bytes());
    if expected != manifest.signature {
        return Err(ManifestError::SignatureInvalid);
    }
    if now < manifest.valid_from || now > manifest.valid_until {
        return Err(ManifestError::OutsideWindow);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fields(now: DateTime<Utc>) -> ManifestFields {
        ManifestFields {
            venue_id: "venue-hre-01".into(),
            event_id: "evt-praise-night".into(),
            valid_from: now,
            valid_until: now + chrono::Duration::hours(6),
            expected_admissions: 1_200,
            serial_start: 10_001,
        }
    }

    #[test]
    fn sign_and_verify_round_trip() {
        let now = Utc::now();
        let manifest = sign_manifest(fields(now), b"issuer-key");
        assert!(verify_manifest(&manifest, b"issuer-key", now).is_ok());
    }

    #[test]
    fn tampered_fields_rejected() {
        let now = Utc::now();
        let mut manifest = sign_manifest(fields(now), b"issuer-key");
        manifest.expected_admissions = 9_999; // inflate the manifest
        assert_eq!(
            verify_manifest(&manifest, b"issuer-key", now),
            Err(ManifestError::SignatureInvalid)
        );
    }

    #[test]
    fn outside_window_rejected() {
        let now = Utc::now();
        let manifest = sign_manifest(fields(now), b"issuer-key");
        let later = now + chrono::Duration::hours(7);
        assert_eq!(
            verify_manifest(&manifest, b"issuer-key", later),
            Err(ManifestError::OutsideWindow)
        );
    }
}
