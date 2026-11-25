"use client";

/**
 * R4 MyAccountView — the account surface (facts E13/E17): profile header +
 * favorites grid + ticket alerts / onsale reminders / watchlist, all
 * account-scoped via the real session (fanFetch). Every row is the fan's own
 * (ownership enforced engine-side by user_id on every query); remove buttons
 * act on the row ids the engine returned for THIS fan. Empty states are
 * honest — nothing renders that the engine did not return.
 *
 * The "set an alert" entry point on an event page belongs to A5's event
 * surface (coordination); this view manages what exists.
 */
import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle, Bell, Bookmark, CalendarClock, Eye, Heart, Loader2, LogOut, MapPin, X,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EngineError, fmtDate } from "@/lib/engine";
import { clearFanSession, fanFetch, getFanSession, type FanSession } from "@/lib/fan-auth";
import type { ViewProps } from "@/lib/views";

interface FavoriteEntry {
  event_id: string;
  created_at: string;
  event: {
    id: string; slug: string; title: string; category: string; city: string;
    venue: string; starts_at: string; cover: string; currency: string;
    market: string; status: string; transfer_enabled: boolean;
  };
}

interface AlertEntry {
  id: string;
  event_id: string;
  kind: "ALERT" | "REMINDER" | "WATCHLIST";
  created_at: string;
  event: { slug: string; title: string; city: string; venue: string; starts_at: string; cover: string; currency: string; status: string };
}

function FavoriteCard({
  fav,
  onOpen,
  onRemove,
  removing,
}: {
  fav: FavoriteEntry;
  onOpen: (slug: string) => void;
  onRemove: (eventId: string) => void;
  removing: boolean;
}) {
  return (
    <div className="group relative rounded-2xl overflow-hidden border border-th-line bg-th-surface text-left transition-all duration-300 hover:shadow-md hover:-translate-y-0.5">
      <button onClick={() => onOpen(fav.event.slug)} className="block w-full text-left" aria-label={`Open ${fav.event.title}`}>
        <div className="relative aspect-[16/9] overflow-hidden bg-th-deep">
          {fav.event.cover ? (
            <img
              src={fav.event.cover}
              alt=""
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : null}
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-th-danger-fill/90 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-th-on-gold">
            <Heart className="h-3 w-3" aria-hidden /> Favorite
          </span>
        </div>
        <div className="p-3">
          <p className="font-outfit font-semibold text-th-ink leading-tight line-clamp-2">{fav.event.title}</p>
          <p className="mt-1 text-xs text-th-faint flex items-center gap-1">
            <MapPin className="h-3 w-3 shrink-0" aria-hidden /> {fav.event.city}
          </p>
          <p className="mt-0.5 text-xs text-th-muted flex items-center gap-1">
            <CalendarClock className="h-3 w-3 shrink-0 text-th-gold" aria-hidden /> {fmtDate(fav.event.starts_at)}
          </p>
        </div>
      </button>
      <button
        onClick={() => onRemove(fav.event_id)}
        disabled={removing}
        title="Remove from favorites"
        aria-label={`Remove ${fav.event.title} from favorites`}
        className="absolute right-2 top-2 rounded-full bg-th-bg/90 border border-th-line p-1.5 text-th-muted hover:text-th-danger transition-colors"
      >
        {removing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <X className="h-3.5 w-3.5" aria-hidden />}
      </button>
    </div>
  );
}

const KIND_META = {
  ALERT: { label: "Ticket alerts", hint: "Tell me when tickets are running low or drop for this event", icon: <Bell className="h-4 w-4 text-th-gold" aria-hidden /> },
  REMINDER: { label: "Onsale reminders", hint: "Remind me before the on-sale window opens", icon: <CalendarClock className="h-4 w-4 text-th-gold" aria-hidden /> },
  WATCHLIST: { label: "Watchlist", hint: "Events you're tracking for price and availability", icon: <Eye className="h-4 w-4 text-th-gold" aria-hidden /> },
} as const;

function AlertRow({ alert, onOpen, onRemove, removing }: { alert: AlertEntry; onOpen: (slug: string) => void; onRemove: (id: string) => void; removing: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-th-line bg-th-surface px-3 py-2.5">
      <img src={alert.event.cover} alt="" className="h-9 w-14 rounded-md object-cover shrink-0" />
      <button onClick={() => onOpen(alert.event.slug)} className="flex-1 min-w-0 text-left">
        <p className="text-sm font-medium text-th-ink truncate">{alert.event.title}</p>
        <p className="text-xs text-th-faint truncate">
          {alert.event.city} · {fmtDate(alert.event.starts_at)}
        </p>
      </button>
      <Button
        size="sm"
        variant="outline"
        disabled={removing}
        className="border-th-line text-th-muted hover:text-th-danger hover:bg-th-danger/10 h-8 px-2.5"
        onClick={() => onRemove(alert.id)}
        aria-label={`Remove ${KIND_META[alert.kind].label.toLowerCase()} for ${alert.event.title}`}
      >
        {removing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <X className="h-3.5 w-3.5" aria-hidden />}
      </Button>
    </div>
  );
}

export function MyAccountView({ navigate }: ViewProps) {
  const [session, setSession] = useState<FanSession | null>(null);
  const [favorites, setFavorites] = useState<FavoriteEntry[] | null>(null);
  const [alerts, setAlerts] = useState<AlertEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removingFav, setRemovingFav] = useState<string | null>(null);
  const [removingAlert, setRemovingAlert] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);

  useEffect(() => {
    setSession(getFanSession());
  }, []);

  const load = useCallback(async () => {
    if (!getFanSession()) return;
    try {
      const [f, a] = await Promise.all([
        fanFetch<{ favorites: FavoriteEntry[] }>("/api/favorites"),
        fanFetch<{ alerts: AlertEntry[] }>("/api/alerts"),
      ]);
      setFavorites(f.favorites);
      setAlerts(a.alerts);
      setError(null);
    } catch (e) {
      setError(e instanceof EngineError ? e.message : "Failed to load your account");
      setFavorites([]);
      setAlerts([]);
    }
  }, []);

  useEffect(() => {
    if (session) void load();
  }, [session, load]);

  const removeFavorite = useCallback(
    async (eventId: string) => {
      setRemovingFav(eventId);
      try {
        await fanFetch(`/api/favorites/${encodeURIComponent(eventId)}`, { method: "DELETE" });
        setFavorites((rows) => rows?.filter((r) => r.event_id !== eventId) ?? null);
      } catch {
        /* engine refused — the next load shows the truth */
        void load();
      } finally {
        setRemovingFav(null);
      }
    },
    [load],
  );

  const removeAlert = useCallback(
    async (id: string) => {
      setRemovingAlert(id);
      try {
        await fanFetch(`/api/alerts/${encodeURIComponent(id)}`, { method: "DELETE" });
        setAlerts((rows) => rows?.filter((r) => r.id !== id) ?? null);
      } catch {
        void load();
      } finally {
        setRemovingAlert(null);
      }
    },
    [load],
  );

  const signOut = useCallback(async () => {
    try {
      await fanFetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* session already gone engine-side — clearing locally is still correct */
    }
    clearFanSession();
    setSignedOut(true);
    navigate("account");
  }, [navigate]);

  const openEvent = useCallback((slug: string) => navigate("event", { id: slug }), [navigate]);

  if (signedOut || (!session && typeof window !== "undefined" && !getFanSession())) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-6">
        <h1 className="text-2xl font-bold text-th-ink">My Account</h1>
        <div className="rounded-xl border border-th-line bg-th-surface p-6 text-center">
          <p className="text-sm text-th-muted">Sign in to see your favorites, alerts and tickets.</p>
          <Button onClick={() => navigate("account")} className="mt-4 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold h-10">
            Sign in
          </Button>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="rounded-2xl border border-th-line bg-th-surface p-10 flex items-center justify-center text-th-faint">
        <Loader2 className="h-5 w-5 animate-spin mr-2" aria-hidden /> Loading your account…
      </div>
    );
  }

  const byKind = (kind: AlertEntry["kind"]) => alerts?.filter((a) => a.kind === kind) ?? [];

  return (
    <div className="mx-auto max-w-2xl space-y-6 py-6">
      {/* profile header */}
      <div className="rounded-2xl border border-th-line bg-th-surface p-5 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-outfit text-xl font-semibold text-th-ink leading-tight">{session.user.name}</h1>
          <p className="text-sm text-th-muted truncate">{session.user.email}</p>
          <Badge variant="outline" className="mt-2 border-th-gold-fill/50 text-th-gold-text font-mono">
            fan account · session valid
          </Badge>
        </div>
        <Button
          variant="outline"
          onClick={() => void signOut()}
          className="border-th-line text-th-soft hover:bg-th-gold-fill/10 h-10 shrink-0"
          title="Clears this session on the engine and in this browser"
        >
          <LogOut className="h-4 w-4 mr-2" aria-hidden /> Sign out
        </Button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-th-danger/50 bg-th-danger/10 px-4 py-3 text-sm text-th-danger-soft flex items-start gap-2">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden /> {error}
        </div>
      )}

      {/* favorites */}
      <section aria-labelledby="my-favorites">
        <div className="flex items-center gap-2 mb-3">
          <Heart className="h-4 w-4 text-th-danger" aria-hidden />
          <h2 id="my-favorites" className="font-outfit text-lg font-semibold text-th-ink">Favorites</h2>
        </div>
        {favorites === null ? (
          <div className="rounded-xl border border-th-line bg-th-surface p-8 text-center text-th-faint text-sm">
            <Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden /> Loading…
          </div>
        ) : favorites.length === 0 ? (
          <div className="rounded-xl border border-dashed border-th-line p-8 text-center">
            <Bookmark className="h-8 w-8 text-th-ghost mx-auto mb-2" aria-hidden />
            <p className="text-th-soft font-medium">No favorites yet</p>
            <p className="text-sm text-th-faint mt-1">
              Events you favorite keep their dates and price drops one tap away.
            </p>
            <Button size="sm" variant="outline" className="mt-3 border-th-gold-fill/50 text-th-gold-text hover:bg-th-gold-fill/10" onClick={() => navigate("home")}>
              Discover events
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {favorites.map((f) => (
              <FavoriteCard key={f.event_id} fav={f} onOpen={openEvent} onRemove={(id) => void removeFavorite(id)} removing={removingFav === f.event_id} />
            ))}
          </div>
        )}
      </section>

      {/* alerts / reminders / watchlist */}
      {(["ALERT", "REMINDER", "WATCHLIST"] as const).map((kind) => {
        const meta = KIND_META[kind];
        const rows = byKind(kind);
        return (
          <section key={kind} aria-labelledby={`my-${kind.toLowerCase()}`}>
            <div className="flex items-center gap-2 mb-3">
              {meta.icon}
              <h2 id={`my-${kind.toLowerCase()}`} className="font-outfit text-lg font-semibold text-th-ink">{meta.label}</h2>
              {alerts !== null && rows.length > 0 && (
                <Badge variant="outline" className="border-th-line text-th-muted font-mono">{rows.length}</Badge>
              )}
            </div>
            {alerts === null ? (
              <div className="rounded-xl border border-th-line bg-th-surface p-6 text-center text-th-faint text-sm">
                <Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden /> Loading…
              </div>
            ) : rows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-th-line p-6 text-center">
                <p className="text-th-soft font-medium">Nothing here yet</p>
                <p className="text-sm text-th-faint mt-1">{meta.hint}.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {rows.map((a) => (
                  <AlertRow key={a.id} alert={a} onOpen={openEvent} onRemove={(id) => void removeAlert(id)} removing={removingAlert === a.id} />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
