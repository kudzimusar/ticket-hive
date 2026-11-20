//! Shared adapter plumbing: transports, receipt store, constant-time compare.

use crate::{RailError, RailKind};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;

/// Case-insensitive webhook header bag.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct WebhookHeaders {
    entries: Vec<(String, String)>,
}

impl WebhookHeaders {
    pub fn new() -> Self {
        Self::default()
    }
    pub fn insert(&mut self, name: impl Into<String>, value: impl Into<String>) {
        let name: String = name.into();
        self.entries.retain(|(n, _)| !n.eq_ignore_ascii_case(&name));
        self.entries.push((name, value.into()));
    }
    pub fn get(&self, name: &str) -> Option<&str> {
        self.entries
            .iter()
            .find(|(n, _)| n.eq_ignore_ascii_case(name))
            .map(|(_, v)| v.as_str())
    }
}

impl From<Vec<(String, String)>> for WebhookHeaders {
    fn from(entries: Vec<(String, String)>) -> Self {
        let mut headers = Self::new();
        for (n, v) in entries {
            headers.insert(n, v);
        }
        headers
    }
}

/// Provider-side status polled by redirect+poll rails (Paynow).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum PspStatus {
    Pending,
    Succeeded,
    Failed,
}

/// Injectable provider transport — the seam where real HTTP lives in
/// production; sandbox transports drive the Phase 0 demos.
#[async_trait::async_trait]
pub trait PspTransport: Send + Sync {
    async fn submit(&self, intent_id: &str) -> Result<PspStatus, RailError>;
    async fn poll(&self, provider_txn_id: &str) -> Result<PspStatus, RailError>;
}

/// Immutable webhook receipt store contract — dedup by (provider, event id).
pub trait WebhookReceiptStore: Send + Sync {
    /// Returns `false` when the receipt already exists (duplicate callback).
    fn store_receipt(&self, provider: RailKind, event_id: &str, receipt_hash: &str) -> bool;
    fn has_receipt(&self, provider: RailKind, event_id: &str) -> bool;
}

/// In-memory receipt store (sandbox + tests).
#[derive(Default)]
pub struct InMemoryReceiptStore {
    receipts: Mutex<HashMap<(String, String), String>>,
}

impl InMemoryReceiptStore {
    pub fn new() -> Self {
        Self::default()
    }
}

impl WebhookReceiptStore for InMemoryReceiptStore {
    fn store_receipt(&self, provider: RailKind, event_id: &str, receipt_hash: &str) -> bool {
        let mut receipts = self.receipts.lock().expect("receipt store");
        receipts
            .insert(
                (provider.as_str().to_string(), event_id.to_string()),
                receipt_hash.to_string(),
            )
            .is_none()
    }
    fn has_receipt(&self, provider: RailKind, event_id: &str) -> bool {
        self.receipts
            .lock()
            .expect("receipt store")
            .contains_key(&(provider.as_str().to_string(), event_id.to_string()))
    }
}

/// Constant-time byte comparison for signature checks (no early exit).
pub fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff: u8 = 0;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// Stripe-style timestamp tolerance check (±300s, view 11).
pub fn within_tolerance(received_ts: i64, now_ts: i64, tolerance_secs: i64) -> bool {
    (received_ts - now_ts).abs() <= tolerance_secs
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn constant_time_eq_basic() {
        assert!(constant_time_eq(b"abcdef", b"abcdef"));
        assert!(!constant_time_eq(b"abcdef", b"abcdeg"));
        assert!(!constant_time_eq(b"abc", b"abcd"));
    }

    #[test]
    fn headers_case_insensitive() {
        let mut h = WebhookHeaders::new();
        h.insert("X-Paystack-Signature", "sig-1");
        assert_eq!(h.get("x-paystack-signature"), Some("sig-1"));
    }

    #[test]
    fn receipt_store_dedups() {
        let store = InMemoryReceiptStore::new();
        assert!(store.store_receipt(RailKind::Paystack, "evt-1", "hash-1"));
        assert!(
            !store.store_receipt(RailKind::Paystack, "evt-1", "hash-1"),
            "duplicate"
        );
        assert!(store.has_receipt(RailKind::Paystack, "evt-1"));
    }

    #[test]
    fn tolerance_window() {
        assert!(within_tolerance(1_000, 1_200, 300));
        assert!(
            !within_tolerance(1_000, 1_400, 300),
            "stale/replayed timestamp rejected"
        );
    }
}
