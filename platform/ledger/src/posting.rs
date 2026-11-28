//! Postings — the Dr → Cr legs of every economic event (view 10).
//!
//! PROPERTY (view 16): every event's postings sum to zero.

use crate::account::Account;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Posting {
    pub account: Account,
    pub dr: u64,
    pub cr: u64,
}

impl Posting {
    pub fn dr(account: Account, amount: u64) -> Self {
        Self {
            account,
            dr: amount,
            cr: 0,
        }
    }
    pub fn cr(account: Account, amount: u64) -> Self {
        Self {
            account,
            dr: 0,
            cr: amount,
        }
    }
}

/// Every event's postings sum to zero: Σ Dr == Σ Cr (view 16 PROPERTY).
pub fn balanced(postings: &[Posting]) -> bool {
    let dr: u128 = postings.iter().map(|p| u128::from(p.dr)).sum();
    let cr: u128 = postings.iter().map(|p| u128::from(p.cr)).sum();
    dr == cr && dr > 0
}

/// Memo events carry no postings (PaymentIntentCreated — "memo only, no
/// postings before capture", view 10); those are trivially "balanced" as
/// empty sets.
pub fn balanced_or_empty(postings: &[Posting]) -> bool {
    postings.is_empty() || balanced(postings)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::account::{Currency, Rail};

    #[test]
    fn captured_payment_balances() {
        let p = vec![
            Posting::dr(
                Account::RailClearing {
                    rail: Rail::Paynow,
                    ccy: Currency::Usd,
                },
                4_635,
            ),
            Posting::cr(Account::Escrow, 4_635),
        ];
        assert!(balanced(&p));
    }

    #[test]
    fn unbalanced_rejected() {
        let p = vec![
            Posting::dr(Account::Escrow, 100),
            Posting::cr(Account::PlatformRevenue, 90),
        ];
        assert!(!balanced(&p));
    }
}
