"use client";

/**
 * Venue layout editor (R8 / E19, TM1-class) — the drag-and-drop surface that
 * closed the "venue_map JSON is hand-built" gap.
 *
 * Two modes, ONE component:
 *  - CREATE: embedded in the promoter console's new-event form. The editor
 *    owns the visual draft (draggable section cards) and hands the console
 *    the exact creation payload POST /api/promoter/events already consumes
 *    (venue_map_kind + zones + tiers) — the ≤1-min "live in discovery" flow
 *    is untouched.
 *  - EDIT: pointed at an existing event (GET /api/promoter/events/:slug/
 *    venue-map). Sections reorder with dnd-kit (pointer + keyboard
 *    sensors), each card maps one section → one zone → one price tier with
 *    live capacity math, and the all-in price preview per section comes
 *    from the REAL engine (POST /api/pricing/preview, cheapest-rail
 *    default, fee class selectable). Save is a guarded PUT: the engine
 *    refuses with an honest 409 the moment any seat/right/hold/alloc/comp
 *    exists — nothing here can break the FREE == remaining conservation
 *    invariant.
 *
 * Accessibility: 44px touch targets on every button and drag handle,
 * dnd-kit KeyboardSensor (space picks up · arrows move · space drops) with
 * live announcements, aria labels on every control, semantic list roles.
 * Responsive: single-column cards from 375px up; no horizontal scroll.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type NamedExoticComponent } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DndContextProps,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle, CheckCircle2, Copy, GripVertical, LayoutGrid, Loader2, Lock, Plus, Save, Trash2,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EngineError, engineFetch, fmtMinor, fmtTime, type EventDetail, type PriceQuote } from "@/lib/engine";
import type { VenueDraft, VenueExtraTier, VenueMapResponse, VenueMapSaveResponse, VenueSectionDraft } from "./venue-editor-types";

/* ---------------- constants & helpers ---------------- */

const ROWS_MAX = 20;
const SEATS_PER_ROW_MAX = 30;
const MAX_SECTIONS = 24;

/** The default create-mode draft: two sections so drag-reorder is visible
 * from the first render (mirrors the old form's two starting tiers). */
export function defaultCreateDraft(): VenueDraft {
  return {
    kind: "ga",
    seatLevel: false,
    sections: [
      { id: "s1", name: "Main Floor", zone: "Main Floor", tierId: "", tierName: "Early Bird", price: "10", qty: "200", rows: "8", seatsPerRow: "12" },
      { id: "s2", name: "Golden Circle", zone: "Golden Circle", tierId: "", tierName: "Standard", price: "15", qty: "150", rows: "6", seatsPerRow: "10" },
    ],
  };
}

const EMPTY_DRAFT: VenueDraft = { kind: "ga", seatLevel: false, sections: [] };

function newSectionId(sections: VenueSectionDraft[]): string {
  let i = sections.length + 1;
  const taken = new Set(sections.map((s) => s.id));
  while (taken.has(`s${i}`)) i++;
  return `s${i}`;
}

/** Parse a positive int input; null when not a clean integer. */
function parseIntStrict(v: string): number | null {
  if (!/^\d+$/.test(v.trim())) return null;
  return Number(v.trim());
}

/** money (major units as typed) → minor units; null when unparseable. */
function parseMoneyToMinor(v: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(v.trim())) return null;
  return Math.round(Number(v.trim()) * 100);
}

const minorToMajor = (minor: number): string => (minor / 100).toFixed(2);

interface QuoteLite {
  total: number;
  face: number;
  fan_fee: number;
  payment_line: number;
  vat: number;
}

/* ---------------- one sortable section card ---------------- */

interface SectionCardProps {
  section: VenueSectionDraft;
  index: number;
  mode: "create" | "edit";
  kind: "ga" | "seated";
  currency: string;
  tiers: VenueMapResponse["tiers"];
  quote?: QuoteLite | "error";
  problem: string | null;
  onChange: (patch: Partial<VenueSectionDraft>) => void;
  onRemove: () => void;
  onDuplicate: () => void;
}

function SectionCard({ section, index, mode, kind, currency, tiers, quote, problem, onChange, onRemove, onDuplicate }: SectionCardProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: section.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : undefined,
  };
  const tierOptions = useMemo(() => tiers.map((t) => ({ value: t.id, label: `${t.name} — ${fmtMinor(t.price_minor, currency)} · ${t.remaining.toLocaleString()} saleable` })), [tiers, currency]);
  const seated = kind === "seated";
  const seatCount = (parseIntStrict(section.rows) ?? 0) * (parseIntStrict(section.seatsPerRow) ?? 0);

  return (
    <div
      ref={setNodeRef}
      style={style}
      role="listitem"
      aria-label={`Section ${index + 1}: ${section.name || "untitled"}`}
      className={`rounded-xl border p-3.5 ${isDragging ? "border-th-gold-fill/60 bg-th-tile" : "border-th-line bg-th-tile"} ${problem ? "border-th-danger/40" : ""}`}
    >
      <div className="flex items-start gap-2">
        {/* drag handle — 44px target, keyboard operable (space/arrows) */}
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Reorder section ${section.name || index + 1}. Press space to pick up, arrow keys to move, space to drop.`}
          className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-th-line bg-th-surface text-th-faint transition-colors hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill touch-none cursor-grab active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4" aria-hidden />
        </button>

        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label htmlFor={`ve-name-${section.id}`} className="mb-1 block text-xs text-th-soft">Section {index + 1} name</label>
              <Input
                id={`ve-name-${section.id}`}
                value={section.name}
                onChange={(e) => onChange({ name: e.target.value, zone: section.zone === section.name ? e.target.value : section.zone })}
                placeholder="e.g. Main Floor"
                className="h-11 bg-th-bg border-th-line text-th-ink"
                maxLength={80}
              />
            </div>
            <div>
              <label htmlFor={`ve-zone-${section.id}`} className="mb-1 block text-xs text-th-soft">Zone</label>
              <Input
                id={`ve-zone-${section.id}`}
                value={section.zone}
                onChange={(e) => onChange({ zone: e.target.value })}
                placeholder={section.name || "defaults to the section name"}
                className="h-11 bg-th-bg border-th-line text-th-ink"
                maxLength={80}
              />
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {mode === "edit" ? (
              <div>
                <label htmlFor={`ve-tier-${section.id}`} className="mb-1 block text-xs text-th-soft">Price tier (event tiers)</label>
                <select
                  id={`ve-tier-${section.id}`}
                  value={section.tierId}
                  onChange={(e) => {
                    const t = tiers.find((x) => x.id === e.target.value);
                    if (t) {
                      // picking a tier adopts its zone (the canonical chain:
                      // section → zone → tier) and its saved price as the draft
                      onChange({ tierId: t.id, tierName: t.name, zone: t.zone_name || section.zone, price: minorToMajor(t.price_minor) });
                    } else {
                      onChange({ tierId: "", tierName: section.name });
                    }
                  }}
                  className="h-11 w-full rounded-md border border-th-line bg-th-bg px-2 text-sm text-th-ink"
                >
                  <option value="">＋ New tier…</option>
                  {tierOptions.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label htmlFor={`ve-tiername-${section.id}`} className="mb-1 block text-xs text-th-soft">Price tier name</label>
                <Input
                  id={`ve-tiername-${section.id}`}
                  value={section.tierName}
                  onChange={(e) => onChange({ tierName: e.target.value })}
                  placeholder={section.name || "e.g. Early Bird"}
                  className="h-11 bg-th-bg border-th-line text-th-ink"
                  maxLength={60}
                />
              </div>
            )}
            <div>
              <label htmlFor={`ve-price-${section.id}`} className="mb-1 block text-xs text-th-soft">Face price ({currency})</label>
              <Input
                id={`ve-price-${section.id}`}
                value={section.price}
                onChange={(e) => onChange({ price: e.target.value })}
                inputMode="decimal"
                placeholder="0.00"
                className="h-11 bg-th-bg border-th-line text-th-ink"
              />
            </div>
          </div>

          {seated ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label htmlFor={`ve-rows-${section.id}`} className="mb-1 block text-xs text-th-soft">Rows (1–{ROWS_MAX})</label>
                <Input
                  id={`ve-rows-${section.id}`}
                  value={section.rows}
                  onChange={(e) => onChange({ rows: e.target.value })}
                  inputMode="numeric"
                  className="h-11 bg-th-bg border-th-line text-th-ink"
                />
              </div>
              <div>
                <label htmlFor={`ve-spr-${section.id}`} className="mb-1 block text-xs text-th-soft">Seats per row (1–{SEATS_PER_ROW_MAX})</label>
                <Input
                  id={`ve-spr-${section.id}`}
                  value={section.seatsPerRow}
                  onChange={(e) => onChange({ seatsPerRow: e.target.value })}
                  inputMode="numeric"
                  className="h-11 bg-th-bg border-th-line text-th-ink"
                />
              </div>
            </div>
          ) : (
            <div className="sm:max-w-xs">
              <label htmlFor={`ve-qty-${section.id}`} className="mb-1 block text-xs text-th-soft">Capacity — saleable (tier remaining)</label>
              <Input
                id={`ve-qty-${section.id}`}
                value={section.qty}
                onChange={(e) => onChange({ qty: e.target.value })}
                inputMode="numeric"
                placeholder="e.g. 200"
                className="h-11 bg-th-bg border-th-line text-th-ink"
              />
            </div>
          )}

          {/* live math + all-in preview (the engine is the authority) */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] font-mono">
            <span className="rounded-full border border-th-line bg-th-surface px-2.5 py-1 text-th-soft">
              {seated ? `${section.rows || "?"} × ${section.seatsPerRow || "?"} = ${seatCount} seats` : `${section.qty || "?"} saleable`}
            </span>
            <span className="text-th-ghost">{section.id}</span>
            {mode === "edit" && section.tierId && (
              quote === undefined ? (
                <span className="text-th-faint">all-in preview…</span>
              ) : quote === "error" ? (
                <span className="text-th-warn">all-in preview unavailable</span>
              ) : (
                <span className="text-th-ok-soft">
                  all-in {fmtMinor(quote.total, currency)} (face {fmtMinor(quote.face, currency)} + fees {fmtMinor(quote.total - quote.face, currency)})
                </span>
              )
            )}
            {mode === "edit" && section.tierId && quote && quote !== "error" && parseMoneyToMinor(section.price) !== null && quote.face !== parseMoneyToMinor(section.price) && (
              <span className="text-th-warn">draft face {fmtMinor(parseMoneyToMinor(section.price), currency)} — save to refresh</span>
            )}
          </div>

          {problem && (
            <p role="alert" className="flex items-start gap-1.5 text-xs text-th-danger-soft">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              {problem}
            </p>
          )}
        </div>

        {/* per-card actions — 44px targets */}
        <div className="flex shrink-0 gap-1 sm:flex-col">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 text-th-faint hover:text-th-ink"
            aria-label={`Duplicate section ${section.name || index + 1}`}
            onClick={onDuplicate}
          >
            <Copy className="h-4 w-4" aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 text-th-faint hover:text-th-danger"
            aria-label={`Remove section ${section.name || index + 1}`}
            onClick={onRemove}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- the editor ---------------- */

/**
 * @dnd-kit/core 6.3.1 typings expose live-region announcements only under
 * `accessibility.announcements` — and at runtime DndContext ignores a
 * top-level `announcements` prop entirely. This typed alias keeps the call
 * site typechecking WITHOUT changing what the runtime receives (the prop is
 * still typed). LR03 fix: the live region is ACTIVATED through the
 * runtime-supported `accessibility={{ announcements }}` prop (dnd-kit
 * 6.3.1 spreads only props.accessibility; the alias stays as a harmless
 * compatibility type).
 */
const DndContextWithAnnouncements = DndContext as unknown as NamedExoticComponent<
  DndContextProps & { announcements?: Announcements }
>;

export interface VenueLayoutEditorProps {
  mode: "create" | "edit";
  /** create mode: the console-owned draft (controlled). */
  draft?: VenueDraft;
  /** create mode: called on every change. */
  onChange?: (d: VenueDraft) => void;
  /** edit mode: the event slug (null → placeholder). */
  slug?: string | null;
  /** create mode: currency of the market (USD/ZAR). */
  currency?: string;
  /** edit mode: fired after a successful PUT (console reloads its catalog). */
  onSaved?: () => void;
}

export function VenueLayoutEditor({ mode, draft: controlledDraft, onChange, slug, currency = "USD", onSaved }: VenueLayoutEditorProps) {
  const [editDraft, setEditDraft] = useState<VenueDraft | null>(null);
  const [tiers, setTiers] = useState<VenueMapResponse["tiers"]>([]);
  const [extraTiers, setExtraTiers] = useState<VenueExtraTier[]>([]);
  const [meta, setMeta] = useState<{ title: string; status: string; editable: boolean; reason: string | null } | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rails, setRails] = useState<{ id: string; label: string }[]>([]);
  const [rail, setRail] = useState("");
  const [ccy, setCcy] = useState(currency);
  const [quotes, setQuotes] = useState<Record<string, QuoteLite | "error">>({});
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [revisions, setRevisions] = useState<VenueMapResponse["revisions"]>([]);
  const [revisionSeq, setRevisionSeq] = useState(0);
  const loadSeq = useRef(0);

  const draft = mode === "create" ? (controlledDraft ?? defaultCreateDraft()) : (editDraft ?? EMPTY_DRAFT);
  const money = mode === "create" ? currency : ccy;

  const applyDraft = useCallback(
    (next: VenueDraft) => {
      if (mode === "create") onChange?.(next);
      else setEditDraft(next);
    },
    [mode, onChange],
  );

  /* ---- edit mode: load the map + tiers + rails (one pass per slug) ---- */
  useEffect(() => {
    if (mode !== "edit" || !slug) {
      setEditDraft(null);
      setTiers([]);
      setExtraTiers([]);
      setMeta(null);
      setLoadError(null);
      setQuotes({});
      setRevisions([]);
      setRevisionSeq(0);
      setSaveError(null);
      setSaveSuccess(null);
      return;
    }
    loadSeq.current += 1;
    const seq = loadSeq.current;
    setLoading(true);
    setLoadError(null);
    setSaveError(null);
    setSaveSuccess(null);
    void (async () => {
      try {
        const [vm, detail] = await Promise.all([
          engineFetch<VenueMapResponse>(`/api/promoter/events/${encodeURIComponent(slug)}/venue-map`, { role: "promoter" }),
          engineFetch<EventDetail>(`/api/events/${encodeURIComponent(slug)}`),
        ]);
        if (seq !== loadSeq.current) return;
        const usedTierIds = new Set<string>();
        const sections: VenueSectionDraft[] = (vm.venue_map?.sections ?? []).map((s) => {
          const tier = vm.tiers.find((t) => t.zone_name === s.zone || t.zone_id === s.zone);
          if (tier) usedTierIds.add(tier.id);
          return {
            id: s.id,
            name: s.name,
            // normalize id-style zone refs to the tier's zone NAME (the
            // canonical chain the creation path + seeder share)
            zone: tier?.zone_name || s.zone,
            tierId: tier?.id ?? "",
            tierName: tier?.name ?? s.name,
            price: tier ? minorToMajor(tier.price_minor) : "0",
            qty: String(tier?.remaining ?? 0),
            rows: String(s.rows ?? 8),
            seatsPerRow: String(s.seats_per_row ?? 12),
          };
        });
        setEditDraft({
          kind: vm.venue_map?.kind === "seated" ? "seated" : "ga",
          seatLevel: vm.venue_map?.seat_level === true,
          sections,
        });
        setTiers(vm.tiers);
        setExtraTiers(
          vm.tiers
            .filter((t) => !usedTierIds.has(t.id))
            .map((t) => ({ id: t.id, name: t.name, zone: t.zone_name || t.zone_id, price: minorToMajor(t.price_minor), qty: String(t.remaining) })),
        );
        setMeta({ title: vm.title, status: vm.status, editable: vm.editable, reason: vm.edit_blocked_reason });
        setRevisions(vm.revisions);
        setRevisionSeq(vm.revision_seq ?? 0);
        setQuotes({});
        const railOptions = (detail.rails ?? []).map((r) => ({ id: r.id, label: r.label }));
        setRails(railOptions);
        setRail(detail.from_price?.rail ?? railOptions[0]?.id ?? "");
        setCcy(detail.currency);
      } catch (e) {
        if (seq !== loadSeq.current) return;
        setEditDraft(null);
        setLoadError(e instanceof Error ? e.message : "Failed to load the venue map");
      } finally {
        if (seq === loadSeq.current) setLoading(false);
      }
    })();
  }, [mode, slug]);

  /* ---- edit mode: live all-in preview per SAVED tier (engine authority) ---- */
  const previewTierKey = mode === "edit" ? [...new Set(draft.sections.filter((s) => s.tierId).map((s) => s.tierId))].join(",") : "";
  useEffect(() => {
    if (mode !== "edit" || !slug || !previewTierKey || !rail) return;
    let alive = true;
    const ids = previewTierKey.split(",").filter(Boolean);
    void (async () => {
      const entries: [string, QuoteLite | "error"][] = [];
      await Promise.all(
        ids.map(async (id) => {
          try {
            const res = await engineFetch<{ quote: PriceQuote; rail: string }>("/api/pricing/preview", {
              method: "POST",
              role: "promoter",
              body: { slug, tier_id: id, rail, qty: 1 },
            });
            entries.push([id, { total: res.quote.total, face: res.quote.face, fan_fee: res.quote.fan_fee, payment_line: res.quote.payment_line, vat: res.quote.vat }]);
          } catch {
            entries.push([id, "error"]);
          }
        }),
      );
      if (alive) setQuotes(Object.fromEntries(entries));
    })();
    return () => {
      alive = false;
    };
  }, [mode, slug, previewTierKey, rail]);

  /* ---- draft mutations ---- */

  const updateSection = useCallback(
    (id: string, patch: Partial<VenueSectionDraft>) => {
      applyDraft({ ...draft, sections: draft.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
    },
    [applyDraft, draft],
  );

  const addSection = useCallback(() => {
    if (draft.sections.length >= MAX_SECTIONS) return;
    const id = newSectionId(draft.sections);
    const name = `Section ${draft.sections.length + 1}`;
    applyDraft({
      ...draft,
      sections: [
        ...draft.sections,
        { id, name, zone: name, tierId: "", tierName: name, price: "10", qty: "100", rows: "8", seatsPerRow: "12" },
      ],
    });
  }, [applyDraft, draft]);

  const duplicateSection = useCallback(
    (id: string) => {
      if (draft.sections.length >= MAX_SECTIONS) return;
      const src = draft.sections.find((s) => s.id === id);
      if (!src) return;
      const nid = newSectionId(draft.sections);
      applyDraft({
        ...draft,
        sections: [...draft.sections, { ...src, id: nid, name: `${src.name} (copy)`, zone: src.zone === src.name ? `${src.name} (copy)` : src.zone, tierId: "" }],
      });
    },
    [applyDraft, draft],
  );

  const removeSection = useCallback(
    (id: string) => {
      applyDraft({ ...draft, sections: draft.sections.filter((s) => s.id !== id) });
    },
    [applyDraft, draft],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const nameOf = useCallback((id: string | number) => draft.sections.find((s) => s.id === id)?.name ?? String(id), [draft.sections]);

  const announcements = useMemo<Announcements>(
    () => ({
      onDragStart: ({ active }) => `Picked up section ${nameOf(active.id)}`,
      onDragOver: ({ active, over }) => (over ? `Section ${nameOf(active.id)} moved over section ${nameOf(over.id)}` : "No section under the pointer"),
      onDragEnd: ({ active, over }) => (over && active.id !== over.id ? `Section ${nameOf(active.id)} dropped at position of section ${nameOf(over.id)}` : "Drop cancelled"),
      onDragCancel: () => "Drag cancelled — the section order is unchanged",
    }),
    [nameOf],
  );

  const onDragEnd = useCallback(
    (e: DragEndEvent) => {
      const { active, over } = e;
      if (!over || active.id === over.id) return;
      const oldIndex = draft.sections.findIndex((s) => s.id === active.id);
      const newIndex = draft.sections.findIndex((s) => s.id === over.id);
      if (oldIndex < 0 || newIndex < 0) return;
      applyDraft({ ...draft, sections: arrayMove(draft.sections, oldIndex, newIndex) });
    },
    [applyDraft, draft],
  );

  /* ---- validation (mirrors the engine's own bounds) ---- */

  const problems = useMemo(() => {
    const list: string[] = [];
    if (draft.sections.length === 0) list.push("at least one section is required");
    if (draft.sections.length > MAX_SECTIONS) list.push(`sections are capped at ${MAX_SECTIONS}`);
    const seenIds = new Set<string>();
    const seenTiers = new Map<string, string>();
    for (const [i, s] of draft.sections.entries()) {
      const label = `section ${i + 1} (${s.name || "untitled"})`;
      if (!s.name.trim()) list.push(`${label}: name is required`);
      if (!s.zone.trim() && !s.name.trim()) list.push(`${label}: zone is required`);
      if (seenIds.has(s.id)) list.push(`${label}: duplicate section id ${s.id}`);
      seenIds.add(s.id);
      if (parseMoneyToMinor(s.price) === null) list.push(`${label}: price must look like 20 or 20.50`);
      if (draft.kind === "seated") {
        const rows = parseIntStrict(s.rows);
        const spr = parseIntStrict(s.seatsPerRow);
        if (rows === null || rows < 1 || rows > ROWS_MAX) list.push(`${label}: rows must be an integer 1–${ROWS_MAX}`);
        if (spr === null || spr < 1 || spr > SEATS_PER_ROW_MAX) list.push(`${label}: seats per row must be an integer 1–${SEATS_PER_ROW_MAX}`);
      } else {
        const qty = parseIntStrict(s.qty);
        if (qty === null) list.push(`${label}: capacity must be a whole number`);
      }
      if (mode === "edit" && s.tierId) {
        const taken = seenTiers.get(s.tierId);
        if (taken) list.push(`${label}: tier already used by section "${taken}" — one tier per section (the section → zone → tier chain)`);
        else seenTiers.set(s.tierId, s.name);
      }
      if (mode === "create" && !s.tierName.trim()) list.push(`${label}: price tier name is required`);
    }
    return list;
  }, [draft, mode]);

  /* ---- capacity math (display only; the engine is the authority) ---- */

  const totalCapacity = useMemo(
    () =>
      draft.sections.reduce((sum, s) => {
        if (draft.kind === "seated") return sum + (parseIntStrict(s.rows) ?? 0) * (parseIntStrict(s.seatsPerRow) ?? 0);
        return sum + (parseIntStrict(s.qty) ?? 0);
      }, 0),
    [draft],
  );

  /* ---- edit mode: re-sync the read model (the engine is the authority) ---- */

  const resync = useCallback(async () => {
    if (!slug) return;
    loadSeq.current += 1;
    const seq = loadSeq.current;
    try {
      const vm = await engineFetch<VenueMapResponse>(`/api/promoter/events/${encodeURIComponent(slug)}/venue-map`, { role: "promoter" });
      if (seq !== loadSeq.current) return;
      const usedTierIds = new Set<string>();
      const sections: VenueSectionDraft[] = (vm.venue_map?.sections ?? []).map((s) => {
        const tier = vm.tiers.find((t) => t.zone_name === s.zone || t.zone_id === s.zone);
        if (tier) usedTierIds.add(tier.id);
        return {
          id: s.id,
          name: s.name,
          zone: tier?.zone_name || s.zone,
          tierId: tier?.id ?? "",
          tierName: tier?.name ?? s.name,
          price: tier ? minorToMajor(tier.price_minor) : "0",
          qty: String(tier?.remaining ?? 0),
          rows: String(s.rows ?? 8),
          seatsPerRow: String(s.seats_per_row ?? 12),
        };
      });
      setEditDraft({
        kind: vm.venue_map?.kind === "seated" ? "seated" : "ga",
        seatLevel: vm.venue_map?.seat_level === true,
        sections,
      });
      setTiers(vm.tiers);
      setExtraTiers(
        vm.tiers
          .filter((t) => !usedTierIds.has(t.id))
          .map((t) => ({ id: t.id, name: t.name, zone: t.zone_name || t.zone_id, price: minorToMajor(t.price_minor), qty: String(t.remaining) })),
      );
      setMeta({ title: vm.title, status: vm.status, editable: vm.editable, reason: vm.edit_blocked_reason });
      setRevisions(vm.revisions);
      setRevisionSeq(vm.revision_seq ?? 0);
    } catch {
      /* a re-read failure is non-fatal — the reported save outcome stays on screen */
    }
  }, [slug]);

  /* ---- save (edit mode): the guarded PUT (base_revision = what we saw) ---- */

  const save = useCallback(async () => {
    if (mode !== "edit" || !slug || problems.length || saveBusy) return;
    setSaveBusy(true);
    setSaveError(null);
    setSaveSuccess(null);
    try {
      const payload = {
        // LR03 D2: optimistic concurrency — PUT the revision seq this edit
        // was based on; a concurrent save answers 409 VENUE_MAP_REVISION_CONFLICT
        base_revision: revisionSeq,
        venue_map: {
          version: 1 as const,
          kind: draft.kind,
          ...(draft.seatLevel ? { seat_level: true } : {}),
          sections: draft.sections.map((s) => ({
            id: s.id,
            name: s.name.trim(),
            kind: draft.kind,
            ...(draft.kind === "seated" ? { rows: parseIntStrict(s.rows) ?? 1, seats_per_row: parseIntStrict(s.seatsPerRow) ?? 1 } : {}),
            zone: (s.zone.trim() || s.name.trim()),
          })),
        },
        tiers: [
          ...draft.sections.map((s) => ({
            name: (s.tierName.trim() || s.name.trim()),
            zone: (s.zone.trim() || s.name.trim()),
            price_minor: parseMoneyToMinor(s.price) ?? 0,
            remaining: draft.kind === "seated" ? (parseIntStrict(s.rows) ?? 0) * (parseIntStrict(s.seatsPerRow) ?? 0) : parseIntStrict(s.qty) ?? 0,
            per_order_limit: 4,
          })),
          ...extraTiers.map((t) => ({
            name: t.name.trim() || t.zone,
            zone: t.zone,
            price_minor: parseMoneyToMinor(t.price) ?? 0,
            remaining: parseIntStrict(t.qty) ?? 0,
            per_order_limit: 4,
          })),
        ],
      };
      const res = await engineFetch<VenueMapSaveResponse>(`/api/promoter/events/${encodeURIComponent(slug)}/venue-map`, {
        method: "PUT",
        role: "promoter",
        body: payload,
      });
      setSaveSuccess(`Venue layout saved — ${res.revision.note} · by ${res.revision.actor} · ${res.conservation.note}`);
      setRevisionSeq(res.revision_seq ?? 0);
      onSaved?.();
      // re-sync the read model (tiers may have new ids; locked state, feed)
      await resync();
    } catch (e) {
      // the honest 409s land here and are shown, never hidden; a revision
      // conflict also re-syncs so the editor adopts the winner's map
      setSaveError(e instanceof Error ? e.message : "Save failed");
      if (e instanceof EngineError && (e.code === "VENUE_MAP_REVISION_CONFLICT" || e.status === 409)) void resync();
    } finally {
      setSaveBusy(false);
    }
  }, [mode, slug, problems, saveBusy, draft, extraTiers, revisionSeq, onSaved, resync]);

  /* ---------------- render ---------------- */

  const saveDisabled = mode === "edit" && (!slug || loading || problems.length > 0 || !meta?.editable || saveBusy);

  return (
    <section aria-labelledby="ve-title" className="space-y-4">
      <Card className="border-th-line bg-th-surface">
        <CardContent className="space-y-5 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-th-eyebrow">TM1-class · venue layout editor</p>
              <h3 id="ve-title" className="mt-1 flex items-center gap-2 font-outfit text-base font-semibold text-th-ink">
                <LayoutGrid className="h-4 w-4 text-th-eyebrow" aria-hidden />
                {mode === "create" ? "Floor plan builder" : meta ? `Floor plan — ${meta.title}` : "Floor plan"}
              </h3>
              <p className="mt-1 max-w-xl text-xs text-th-faint">
                Drag sections to reorder the house · each section maps one zone and one price tier · the same venue_map JSON
                {mode === "edit" ? " is PUT back through the guarded engine path (locked the moment a seat moves)." : " feeds the creation flow."}
              </p>
            </div>
            {mode === "edit" && meta && (
              <Badge
                className={`shrink-0 bg-th-surface border text-[10px] ${meta.editable ? "border-th-ok/50 text-th-ok" : "border-th-danger/50 text-th-danger"}`}
              >
                {meta.editable ? <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden /> : <Lock className="mr-1 h-3 w-3" aria-hidden />}
                {meta.editable ? "EDITABLE · ZERO SALES" : "LOCKED"}
              </Badge>
            )}
          </div>

          {/* the honest lock banner — shown before any edit is attempted */}
          {mode === "edit" && meta && !meta.editable && meta.reason && (
            <div role="alert" className="flex items-start gap-2 rounded-xl border border-th-danger/40 bg-th-surface px-3.5 py-2.5 text-sm text-th-danger-soft">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>{meta.reason}</span>
            </div>
          )}
          {mode === "edit" && loadError && (
            <div role="alert" className="rounded-xl border border-th-danger/40 bg-th-surface px-3.5 py-2.5 text-sm text-th-danger-soft">{loadError}</div>
          )}

          {/* house kind + seat-level inventory */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex gap-2" role="group" aria-label="Venue map kind">
              {(["ga", "seated"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    if (draft.kind === k) return;
                    if (k === "seated") {
                      // entering a seated house defaults to seat-level inventory
                      applyDraft({ ...draft, kind: k, seatLevel: true, sections: draft.sections.map((s) => ({ ...s, tierId: "" })) });
                    } else {
                      // GA: capacity rides the tiers; seed qty from tier remaining
                      applyDraft({
                        ...draft,
                        kind: k,
                        seatLevel: false,
                        sections: draft.sections.map((s) => {
                          const t = tiers.find((x) => x.id === s.tierId);
                          return { ...s, qty: t ? String(t.remaining) : s.qty };
                        }),
                      });
                    }
                  }}
                  aria-pressed={draft.kind === k}
                  className={`min-h-11 rounded-full border px-3.5 py-1.5 text-xs transition-colors ${
                    draft.kind === k ? "border-th-gold-fill bg-th-gold-fill/10 text-th-ink" : "border-th-line text-th-faint hover:text-th-soft"
                  }`}
                >
                  {k === "ga" ? "General admission" : "Seated (rows × seats)"}
                </button>
              ))}
            </div>
            {draft.kind === "seated" && (
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-th-soft">
                <input
                  type="checkbox"
                  checked={draft.seatLevel}
                  onChange={(e) => applyDraft({ ...draft, seatLevel: e.target.checked })}
                  className="h-4 w-4 accent-th-gold-fill"
                />
                Seat-level inventory — the map IS the inventory (remaining == seat count)
              </label>
            )}
            {mode === "edit" && rails.length > 0 && (
              <div className="ml-auto">
                <label htmlFor="ve-rail" className="mb-1 block text-xs text-th-soft">Fee class (all-in preview)</label>
                <select
                  id="ve-rail"
                  value={rail}
                  onChange={(e) => setRail(e.target.value)}
                  className="h-11 max-w-[240px] rounded-md border border-th-line bg-th-bg px-2 text-sm text-th-ink"
                >
                  {rails.map((r) => (
                    <option key={r.id} value={r.id}>{r.label}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* the draggable section list */}
          {mode === "edit" && loading ? (
            <div className="flex items-center justify-center rounded-xl border border-th-line bg-th-tile-soft p-8 text-th-faint">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden /> Loading the venue map…
            </div>
          ) : mode === "edit" && !slug ? (
            <p className="rounded-xl border border-th-line bg-th-tile-soft p-4 text-sm text-th-muted">Select an event to edit its floor plan.</p>
          ) : (
            <DndContextWithAnnouncements sensors={sensors} collisionDetection={closestCenter} accessibility={{ announcements }} onDragEnd={onDragEnd}>
              <SortableContext items={draft.sections.map((s) => s.id)} strategy={verticalListSortingStrategy}>
                <div role="list" aria-label="Venue sections in order" className="space-y-2.5">
                  {draft.sections.map((s, i) => (
                    <SectionCard
                      key={s.id}
                      section={s}
                      index={i}
                      mode={mode}
                      kind={draft.kind}
                      currency={money}
                      tiers={tiers}
                      quote={quotes[s.tierId]}
                      problem={null}
                      onChange={(patch) => updateSection(s.id, patch)}
                      onRemove={() => removeSection(s.id)}
                      onDuplicate={() => duplicateSection(s.id)}
                    />
                  ))}
                  {draft.sections.length === 0 && (
                    <p className="rounded-xl border border-th-line bg-th-tile-soft p-4 text-sm text-th-muted">
                      No sections yet — add the first one to start the floor plan.
                    </p>
                  )}
                </div>
              </SortableContext>
            </DndContextWithAnnouncements>
          )}

          {/* add + live totals */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              className="h-11 gap-1.5"
              disabled={draft.sections.length >= MAX_SECTIONS}
              onClick={addSection}
            >
              <Plus className="h-4 w-4" aria-hidden /> Add section
            </Button>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-th-soft" aria-live="polite">
              <span>{draft.sections.length} section{draft.sections.length === 1 ? "" : "s"}</span>
              <span className="text-th-ink">
                {draft.kind === "seated" ? `${totalCapacity.toLocaleString()} seats` : `${totalCapacity.toLocaleString()} saleable`}
                {draft.seatLevel ? " · seat-level" : ""}
              </span>
              <span>{draft.sections.length + extraTiers.length} tier{draft.sections.length + extraTiers.length === 1 ? "" : "s"}</span>
            </div>
          </div>

          {/* extra tiers: pricing without a section — kept, listed, honest */}
          {mode === "edit" && extraTiers.length > 0 && (
            <div className="space-y-2 rounded-xl border border-th-line bg-th-tile-soft p-3.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">Pricing tiers without a section — ride along on save</p>
              {extraTiers.map((t) => (
                <div key={t.id} className="grid grid-cols-[1fr_100px_90px_44px] items-center gap-2">
                  <Input
                    aria-label={`Tier ${t.name} name`}
                    value={t.name}
                    onChange={(e) => setExtraTiers((xs) => xs.map((x) => (x.id === t.id ? { ...x, name: e.target.value } : x)))}
                    className="h-11 bg-th-bg border-th-line text-th-ink text-sm"
                  />
                  <Input
                    aria-label={`Tier ${t.name} price`}
                    value={t.price}
                    inputMode="decimal"
                    onChange={(e) => setExtraTiers((xs) => xs.map((x) => (x.id === t.id ? { ...x, price: e.target.value } : x)))}
                    className="h-11 bg-th-bg border-th-line text-th-ink text-sm"
                  />
                  <Input
                    aria-label={`Tier ${t.name} quantity`}
                    value={t.qty}
                    inputMode="numeric"
                    onChange={(e) => setExtraTiers((xs) => xs.map((x) => (x.id === t.id ? { ...x, qty: e.target.value } : x)))}
                    className="h-11 bg-th-bg border-th-line text-th-ink text-sm"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-11 w-11 text-th-faint hover:text-th-danger"
                    aria-label={`Remove tier ${t.name}`}
                    onClick={() => setExtraTiers((xs) => xs.filter((x) => x.id !== t.id))}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </Button>
                </div>
              ))}
              <p className="text-[10px] text-th-ghost">Zone: {extraTiers[0]?.zone} — these tiers are not on the map; they stay priced and saleable.</p>
            </div>
          )}

          {/* create-mode note: the honest preview boundary */}
          {mode === "create" && (
            <p className="text-[11px] text-th-faint">
              All-in prices are computed by the engine per market and rail — the live per-section all-in preview appears here
              the moment the event exists (open it from the floor plan editor below after publishing).
            </p>
          )}

          {/* save bar (edit mode) */}
          {mode === "edit" && slug && (
            <div className="space-y-2.5 border-t border-th-line pt-4">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  className="h-11 bg-th-gold-fill font-semibold text-th-on-gold hover:bg-th-gold-strong"
                  disabled={saveDisabled}
                  onClick={() => void save()}
                >
                  {saveBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Save className="mr-2 h-4 w-4" aria-hidden />}
                  {saveBusy ? "Saving…" : "Save floor plan"}
                </Button>
                <p className="text-[11px] text-th-faint">
                  {problems.length > 0
                    ? `${problems.length} issue${problems.length === 1 ? "" : "s"} to fix before saving`
                    : meta?.editable
                      ? "replaces the venue_map JSON + re-derives the seat inventory in one transaction"
                      : "the engine refuses layout edits on a house with sales"}
                </p>
              </div>
              {saveError && (
                <div role="alert" className="rounded-xl border border-th-danger/40 bg-th-surface px-3.5 py-2.5 text-sm text-th-danger-soft">
                  <span className="font-semibold">Not saved — </span>
                  {saveError}
                </div>
              )}
              {saveSuccess && (
                <div role="status" className="rounded-xl border border-th-ok/40 bg-th-surface px-3.5 py-2.5 text-sm text-th-ok-soft">
                  {saveSuccess}
                </div>
              )}
              {/* problems list (the engine bounds, mirrored client-side) */}
              {problems.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-xs text-th-danger-soft" role="alert">
                  {problems.slice(0, 6).map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* the pulse-facing changelog (recent venue-map revisions) */}
      {mode === "edit" && slug && revisions.length > 0 && (
        <Card className="border-th-line bg-th-surface">
          <CardContent className="space-y-2 p-4">
            <p className="text-xs text-th-soft">Venue layout changes (feed the S7 promoter pulse)</p>
            <div className="thin-scrollbar max-h-44 divide-y divide-th-line/60 overflow-y-auto rounded-xl border border-th-line bg-th-tile">
              {revisions.map((r) => (
                <div key={r.id} className="flex items-center gap-2.5 px-3.5 py-2 text-xs">
                  <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-th-eyebrow" aria-hidden />
                  <span className="text-th-ink">Venue layout updated — {r.note}</span>
                  <span className="text-th-faint">by {r.actor_name}</span>
                  <span className="ml-auto shrink-0 font-mono text-th-ghost">{fmtTime(r.at)}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
