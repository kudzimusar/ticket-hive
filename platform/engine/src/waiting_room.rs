//! Virtual waiting room — bounded admission to origin (master plan views 9, 14).
//!
//! View 14 S3: "queue page CDN-served with origin rate bounded." The CDN edge
//! absorbs on-sale bursts; the waiting room admits fans FIFO up to the origin
//! capacity token budget (view 9: "on-sale bursts are absorbed at the CDN edge
//! with bounded admission — never billions of requests at the primary
//! transaction database").

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use uuid::Uuid;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub struct TicketId(pub Uuid);

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct QueueTicket {
    pub ticket_id: TicketId,
    pub enqueued_at: DateTime<Utc>,
    pub admitted: bool,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct QueueStats {
    pub waiting: usize,
    pub admitted: usize,
    pub capacity: usize,
}

#[derive(Default)]
pub struct WaitingRoom {
    queue: VecDeque<QueueTicket>,
    admitted: usize,
    capacity: usize,
}

impl WaitingRoom {
    pub fn new(origin_capacity: usize) -> Self {
        Self {
            queue: VecDeque::new(),
            admitted: 0,
            capacity: origin_capacity,
        }
    }

    /// A fan joins the queue (CDN-served page shows position).
    pub fn join(&mut self) -> TicketId {
        let ticket = QueueTicket {
            ticket_id: TicketId(Uuid::new_v4()),
            enqueued_at: Utc::now(),
            admitted: false,
        };
        let id = ticket.ticket_id;
        self.queue.push_back(ticket);
        id
    }

    /// Admit up to `origin_capacity` waiting fans, FIFO. Returns newly
    /// admitted ticket ids — these fans may proceed to hold/pay.
    pub fn try_admit(&mut self, now: DateTime<Utc>) -> Vec<TicketId> {
        let mut admitted_now = Vec::new();
        while self.admitted < self.capacity {
            let Some(ticket) = self.queue.front_mut() else {
                break;
            };
            if ticket.admitted {
                self.queue.pop_front();
                continue;
            }
            ticket.admitted = true;
            self.admitted += 1;
            admitted_now.push(ticket.ticket_id);
            self.queue.pop_front();
        }
        let _ = now; // admission timestamps recorded by the caller (ops metrics)
        admitted_now
    }

    /// Zero-based queue position for a waiting fan.
    pub fn position(&self, ticket_id: TicketId) -> Option<usize> {
        self.queue.iter().position(|t| t.ticket_id == ticket_id)
    }

    pub fn stats(&self) -> QueueStats {
        QueueStats {
            waiting: self.queue.iter().filter(|t| !t.admitted).count(),
            admitted: self.admitted,
            capacity: self.capacity,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ten_k_arrivals_bounded_admission_fifo() {
        // View 16: "10k concurrent fans (est. planning target at lighthouse
        // scale)" — burst absorbed at the edge, bounded admission to origin.
        let mut room = WaitingRoom::new(500);
        let first = room.join();
        for _ in 0..9_999 {
            room.join();
        }
        let admitted = room.try_admit(Utc::now());
        assert_eq!(admitted.len(), 500, "exactly capacity admitted");
        assert_eq!(admitted[0], first, "FIFO order preserved");
        let stats = room.stats();
        assert_eq!(stats.waiting, 9_500);
        assert_eq!(stats.capacity, 500);
    }

    #[test]
    fn position_moves_as_fans_admitted() {
        let mut room = WaitingRoom::new(1);
        let a = room.join();
        let b = room.join();
        assert_eq!(room.position(a), Some(0));
        assert_eq!(room.position(b), Some(1));
        room.try_admit(Utc::now());
        assert_eq!(
            room.position(b),
            Some(0),
            "b moves to front after a admitted"
        );
        assert_eq!(room.position(a), None, "admitted fan leaves the queue");
    }
}
