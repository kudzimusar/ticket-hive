//! Admission-right issuance — one right per paid ticket at PAID/ISSUED
//! (master plan view 13: "Each paid ticket allocates an admission_right_id").

use chrono::{DateTime, Utc};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub enum RightStatus {
    Active,
    Revoked,
    Consumed,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AdmissionRight {
    pub right_id: String,
    pub order_id: String,
    pub event_id: String,
    pub tier_id: String,
    /// Per-holder seed for rotating display codes — never leaves the
    /// issuer + the holder's client (view 13).
    pub holder_seed: [u8; 32],
    pub issued_at: DateTime<Utc>,
    pub status: RightStatus,
}

/// A committed order as handed to the issuer by the engine.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PaidOrder {
    pub order_id: String,
    pub event_id: String,
    pub state: String,
    pub lines: Vec<PaidLine>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PaidLine {
    pub tier_id: String,
    pub qty: u32,
}

#[derive(Debug, Error)]
pub enum IssueError {
    #[error("order is not PAID/ISSUED — no admission rights without a verified webhook (view 28)")]
    OrderNotPaid,
}

/// Issue one admission right per ticket line qty. Requires the order to be
/// in the terminal PAID/ISSUED state.
pub fn issue(paid_order: &PaidOrder) -> Result<Vec<AdmissionRight>, IssueError> {
    if paid_order.state != "PAID_ISSUED" {
        return Err(IssueError::OrderNotPaid);
    }
    let now = Utc::now();
    let mut rights = Vec::new();
    for line in &paid_order.lines {
        for _ in 0..line.qty {
            let mut seed = [0u8; 32];
            rand::thread_rng().fill_bytes(&mut seed);
            rights.push(AdmissionRight {
                right_id: format!("aright_{}", uuid::Uuid::new_v4().simple()),
                order_id: paid_order.order_id.clone(),
                event_id: paid_order.event_id.clone(),
                tier_id: line.tier_id.clone(),
                holder_seed: seed,
                issued_at: now,
                status: RightStatus::Active,
            });
        }
    }
    Ok(rights)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn issue_requires_paid_issued() {
        let order = PaidOrder {
            order_id: "ord-1".into(),
            event_id: "evt-1".into(),
            state: "PAYMENT_PENDING".into(),
            lines: vec![PaidLine {
                tier_id: "ga".into(),
                qty: 2,
            }],
        };
        assert!(matches!(issue(&order), Err(IssueError::OrderNotPaid)));
    }

    #[test]
    fn one_right_per_ticket_with_unique_seeds() {
        let order = PaidOrder {
            order_id: "ord-1".into(),
            event_id: "evt-1".into(),
            state: "PAID_ISSUED".into(),
            lines: vec![PaidLine {
                tier_id: "ga".into(),
                qty: 3,
            }],
        };
        let rights = issue(&order).unwrap();
        assert_eq!(rights.len(), 3);
        let seeds: Vec<&[u8; 32]> = rights.iter().map(|r| &r.holder_seed).collect();
        for i in 0..seeds.len() {
            for j in i + 1..seeds.len() {
                assert_ne!(seeds[i], seeds[j], "per-holder seeds are unique");
            }
        }
    }
}
