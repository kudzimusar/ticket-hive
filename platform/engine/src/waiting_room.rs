//! Virtual waiting room with bounded admission (master plan view 14, S3).
//!
//! The queue page is CDN-served and the origin rate is bounded: arrivals join
//! a FIFO queue, and only up to `origin_capacity` concurrent admitted
//! sessions may touch the transaction path. Ten thousand arrivals against a
//! capacity of five hundred produce exactly five hundred admissions — never
//! billions of requests at the transaction DB (blueprint view 33).
//!
//! Per-token purchase limits (S3 scope): every admitted ticket carries a
//! purchase quota via [`PurchaseToken`], capping hoarder behaviour on hot
//! on-sales.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, VecDeque};
use std::sync::Mutex;
use thiserror::Error;
use uuid::Uuid;

/// Default per-token purchase quota (master plan view 14, S3 scope).
pub const DEFAULT_PURCHASE_QUOTA: u32 = 4;

/// Opaque admission token.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct QueueToken(pub Uuid);

/// A place in the queue.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QueueTicket {
    /// Arrival sequence number (0-based); FIFO order is by `seq`.
    pub seq: u64,
    /// Opaque token presented by the fan's session.
    pub token: QueueToken,
    /// When the ticket was issued.
    pub issued_at: DateTime<Utc>,
    /// Purchase quota attached to this admission.
    pub purchase_quota: u32,
}

impl QueueTicket {
    /// New ticket for arrival sequence `seq`.
    pub fn new(seq: u64, issued_at: DateTime<Utc>, purchase_quota: u32) -> Self {
        QueueTicket {
            seq,
            token: QueueToken(Uuid::new_v4()),
            issued_at,
            purchase_quota,
        }
    }

    /// Mint the per-token purchase allowance for this admission.
    pub fn purchase_token(&self) -> PurchaseToken {
        PurchaseToken {
            ticket_seq: self.seq,
            remaining: self.purchase_quota,
        }
    }
}

/// Per-token purchase limit: authorizes quantities against the admission
/// quota, decrementing as the fan adds tickets.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PurchaseToken {
    ticket_seq: u64,
    remaining: u32,
}

impl PurchaseToken {
    /// Authorizes a purchase of `qty` tickets, returning the remaining
    /// allowance. Errors when the quota would be exceeded.
    pub fn authorize(&mut self, qty: u32) -> Result<u32, WaitingRoomError> {
        let remaining = self
            .remaining
            .checked_sub(qty)
            .ok_or(WaitingRoomError::PurchaseLimitExceeded {
                ticket_seq: self.ticket_seq,
                remaining: self.remaining,
                requested: qty,
            })?;
        self.remaining = remaining;
        Ok(remaining)
    }

    /// Remaining allowance.
    pub fn remaining(&self) -> u32 {
        self.remaining
    }
}

/// Errors from the waiting room.
#[derive(Debug, Error)]
pub enum WaitingRoomError {
    /// Admission quota exceeded for this token.
    #[error("purchase limit exceeded for ticket {ticket_seq}: {remaining} left, {requested} requested")]
    PurchaseLimitExceeded {
        /// Offending ticket.
        ticket_seq: u64,
        /// Allowance before the attempt.
        remaining: u32,
        /// Requested quantity.
        requested: u32,
    },
    /// Ticket is not currently admitted (already released or unknown).
    #[error("ticket {seq} is not admitted")]
    NotAdmitted {
        /// Offending ticket sequence.
        seq: u64,
    },
}

/// Snapshot of waiting-room state.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct QueueStats {
    /// Fans still waiting in the queue.
    pub waiting: usize,
    /// Fans currently admitted (in flight on the transaction path).
    pub admitted: usize,
    /// Last announced origin capacity.
    pub capacity: usize,
}

struct RoomInner {
    queue: VecDeque<QueueTicket>,
    next_seq: u64,
    in_flight: BTreeSet<u64>,
    capacity: usize,
}

/// Bounded-admission virtual waiting room.
///
/// `try_admit(origin_capacity)` is the admission valve: it releases at most
/// `origin_capacity - admitted_in_flight` tickets from the FIFO front. Admitted
/// sessions free their slot with [`WaitingRoom::release_admission`] on
/// checkout completion, abandonment or expiry.
pub struct WaitingRoom {
    inner: Mutex<RoomInner>,
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl WaitingRoom {
    /// Creates a room with an initial origin capacity.
    pub fn new(origin_capacity: usize) -> Self {
        WaitingRoom {
            inner: Mutex::new(RoomInner {
                queue: VecDeque::new(),
                next_seq: 0,
                in_flight: BTreeSet::new(),
                capacity: origin_capacity,
            }),
        }
    }

    /// A fan joins the queue; returns the issued ticket (position = `seq`).
    pub fn arrive(&self, now: DateTime<Utc>) -> QueueTicket {
        let mut inner = lock(&self.inner);
        let ticket = QueueTicket::new(inner.next_seq, now, DEFAULT_PURCHASE_QUOTA);
        inner.next_seq += 1;
        inner.queue.push_back(ticket.clone());
        ticket
    }

    /// Admits from the FIFO front up to the free origin capacity.
    ///
    /// Returns the admitted tickets in arrival order. The announced
    /// `origin_capacity` is recorded for [`WaitingRoom::stats`].
    pub fn try_admit(&self, origin_capacity: usize) -> Vec<QueueTicket> {
        let mut inner = lock(&self.inner);
        inner.capacity = origin_capacity;
        let free = origin_capacity.saturating_sub(inner.in_flight.len());
        let n = free.min(inner.queue.len());
        let mut admitted = Vec::with_capacity(n);
        for _ in 0..n {
            match inner.queue.pop_front() {
                Some(ticket) => {
                    inner.in_flight.insert(ticket.seq);
                    admitted.push(ticket);
                }
                None => break,
            }
        }
        admitted
    }

    /// Frees an admission slot (checkout done, abandoned or expired).
    pub fn release_admission(&self, ticket: &QueueTicket) -> Result<(), WaitingRoomError> {
        let mut inner = lock(&self.inner);
        inner
            .in_flight
            .remove(&ticket.seq)
            .then_some(())
            .ok_or(WaitingRoomError::NotAdmitted { seq: ticket.seq })
    }

    /// Current stats.
    pub fn stats(&self) -> QueueStats {
        let inner = lock(&self.inner);
        QueueStats {
            waiting: inner.queue.len(),
            admitted: inner.in_flight.len(),
            capacity: inner.capacity,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn now() -> DateTime<Utc> {
        Utc::now()
    }

    /// 10,000 arrivals against capacity 500: bounded admission, FIFO order
    /// stable, slots recycle in arrival order after release.
    #[test]
    fn ten_thousand_arrivals_against_capacity_five_hundred() {
        let room = WaitingRoom::new(500);
        for _ in 0..10_000 {
            room.arrive(now());
        }
        assert_eq!(room.stats().waiting, 10_000);

        let first_wave = room.try_admit(500);
        assert_eq!(first_wave.len(), 500, "admission is bounded by capacity");
        let seqs: Vec<u64> = first_wave.iter().map(|t| t.seq).collect();
        let expected: Vec<u64> = (0..500).collect();
        assert_eq!(seqs, expected, "FIFO ordering is stable");

        let stats = room.stats();
        assert_eq!((stats.waiting, stats.admitted, stats.capacity), (9_500, 500, 500));

        // Capacity saturated: a second valve turn admits nobody.
        assert!(room.try_admit(500).is_empty());

        // Releasing 250 slots recycles them to the next 250 in arrival order.
        for ticket in first_wave.iter().take(250) {
            room.release_admission(ticket).expect("release admitted ticket");
        }
        let second_wave = room.try_admit(500);
        assert_eq!(second_wave.len(), 250);
        let seqs: Vec<u64> = second_wave.iter().map(|t| t.seq).collect();
        let expected: Vec<u64> = (500..750).collect();
        assert_eq!(seqs, expected, "recycled slots keep FIFO order");

        let stats = room.stats();
        assert_eq!((stats.waiting, stats.admitted), (9_250, 500));
    }

    /// Concurrent arrivals stay bounded: total = admitted + waiting.
    #[tokio::test]
    async fn parallel_arrivals_remain_bounded() {
        let room = std::sync::Arc::new(WaitingRoom::new(500));
        let total = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let mut handles = Vec::new();
        for _ in 0..16 {
            let room = std::sync::Arc::clone(&room);
            let total = std::sync::Arc::clone(&total);
            handles.push(tokio::spawn(async move {
                for _ in 0..625 {
                    room.arrive(now());
                    total.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                }
            }));
        }
        for h in handles {
            h.await.expect("arrival task panicked");
        }
        assert_eq!(total.load(std::sync::atomic::Ordering::SeqCst), 10_000);
        assert_eq!(room.stats().waiting, 10_000);
        assert_eq!(room.try_admit(500).len(), 500);
        let stats = room.stats();
        assert_eq!(stats.waiting + stats.admitted, 10_000);
        assert_eq!(stats.admitted, 500);
    }

    /// Per-token purchase limits: quota authorizes then rejects.
    #[test]
    fn purchase_tokens_enforce_per_token_limits() {
        let ticket = QueueTicket::new(0, now(), 4);
        let mut token = ticket.purchase_token();
        assert_eq!(token.authorize(4).expect("within quota"), 0);
        match token.authorize(1) {
            Err(WaitingRoomError::PurchaseLimitExceeded { remaining, requested, .. }) => {
                assert_eq!((remaining, requested), (0, 1));
            }
            other => panic!("expected PurchaseLimitExceeded, got {other:?}"),
        }
    }

    /// Releasing a ticket that is not admitted is an error.
    #[test]
    fn releasing_unknown_admission_errors() {
        let room = WaitingRoom::new(10);
        let stranger = QueueTicket::new(999, now(), 4);
        assert!(matches!(
            room.release_admission(&stranger),
            Err(WaitingRoomError::NotAdmitted { seq: 999 })
        ));
    }
}
