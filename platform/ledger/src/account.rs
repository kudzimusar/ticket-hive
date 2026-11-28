//! Chart of accounts (master plan view 10 postings).

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum Rail {
    Paynow,
    Paystack,
    Stripe,
    Paypal,
    Ozow,
}

impl Rail {
    const ALL: [Self; 5] = [
        Self::Paynow,
        Self::Paystack,
        Self::Stripe,
        Self::Paypal,
        Self::Ozow,
    ];

    pub fn as_str(&self) -> &'static str {
        match self {
            Rail::Paynow => "Paynow",
            Rail::Paystack => "Paystack",
            Rail::Stripe => "Stripe",
            Rail::Paypal => "PayPal",
            Rail::Ozow => "Ozow",
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum Currency {
    Usd,
    Zar,
    Zig,
}

impl Currency {
    const ALL: [Self; 3] = [Self::Usd, Self::Zar, Self::Zig];

    pub fn code(&self) -> &'static str {
        match self {
            Currency::Usd => "USD",
            Currency::Zar => "ZAR",
            Currency::Zig => "ZiG",
        }
    }
}

/// Chart of accounts. Money sits in rail/currency-scoped clearing and escrow
/// accounts so three-way reconciliation (ledger ↔ PSP report ↔ bank) is a
/// balance comparison, not a search (view 11 RECONCILE).
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum Account {
    /// Allocation (inventory) ledger: available / held / issued seats.
    InventoryAvailable,
    InventoryHeld,
    InventoryIssued,
    /// Money in flight per rail and currency.
    RailClearing {
        rail: Rail,
        ccy: Currency,
    },
    /// The PSP's own fee owed back to the rail (view 21: rail cost rides the
    /// fan payment line — never promoter or platform money).
    RailClearingPspFee,
    /// Safeguarded (segregated) client money — never platform revenue.
    Escrow,
    PlatformRevenue,
    PromoterPayable,
    VenuePayable,
    ArtistPayable,
    VatPayable,
    WhtPayable,
    /// Safeguarded bank / external rail for payouts.
    SafeguardedBank,
    /// Multicurrency money pots (ZW USD/ZiG segregation, view 21).
    Money {
        ccy: Currency,
    },
}

impl Account {
    /// Decode the exact account labels written by all PostgreSQL journal versions.
    /// Do not normalize, guess or substitute accounts when reading history.
    pub(crate) fn from_ledger_label(label: &str) -> Option<Self> {
        Some(match label {
            "Inventory.Available" => Self::InventoryAvailable,
            "Inventory.Held" => Self::InventoryHeld,
            "Inventory.Issued" => Self::InventoryIssued,
            "RailClearing.Psp.Fee" => Self::RailClearingPspFee,
            "Escrow.ClientMoney" => Self::Escrow,
            "Platform.Revenue" => Self::PlatformRevenue,
            "Promoter.Payable" => Self::PromoterPayable,
            "Venue.Payable" => Self::VenuePayable,
            "Artist.Payable" => Self::ArtistPayable,
            "VAT.Payable" => Self::VatPayable,
            "WHT.Payable" => Self::WhtPayable,
            "Safeguarded.Bank" => Self::SafeguardedBank,
            _ => {
                if let Some(parts) = label.strip_prefix("RailClearing.") {
                    let (rail, ccy) = parts.split_once('.')?;
                    return Some(Self::RailClearing {
                        rail: Rail::ALL.into_iter().find(|value| value.as_str() == rail)?,
                        ccy: Currency::ALL
                            .into_iter()
                            .find(|value| value.code() == ccy)?,
                    });
                }
                let ccy = label.strip_prefix("Money.")?;
                Self::Money {
                    ccy: Currency::ALL
                        .into_iter()
                        .find(|value| value.code() == ccy)?,
                }
            }
        })
    }
}

// These labels are also the PostgreSQL wire format. Keep them stable even if
// user-facing display wording changes.
impl std::fmt::Display for Account {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Account::InventoryAvailable => write!(f, "Inventory.Available"),
            Account::InventoryHeld => write!(f, "Inventory.Held"),
            Account::InventoryIssued => write!(f, "Inventory.Issued"),
            Account::RailClearing { rail, ccy } => {
                write!(f, "RailClearing.{}.{}", rail.as_str(), ccy.code())
            }
            Account::RailClearingPspFee => write!(f, "RailClearing.Psp.Fee"),
            Account::Escrow => write!(f, "Escrow.ClientMoney"),
            Account::PlatformRevenue => write!(f, "Platform.Revenue"),
            Account::PromoterPayable => write!(f, "Promoter.Payable"),
            Account::VenuePayable => write!(f, "Venue.Payable"),
            Account::ArtistPayable => write!(f, "Artist.Payable"),
            Account::VatPayable => write!(f, "VAT.Payable"),
            Account::WhtPayable => write!(f, "WHT.Payable"),
            Account::SafeguardedBank => write!(f, "Safeguarded.Bank"),
            Account::Money { ccy } => write!(f, "Money.{}", ccy.code()),
        }
    }
}
