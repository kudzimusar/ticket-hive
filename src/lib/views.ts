/**
 * The view system (R2/R3 gap-closure contract, TH-REA-GAP-CLOSURE-R2-R8-01).
 * One route per the operating baseline — every public surface is a VIEW the
 * AppShell renders from client state, deep-linkable where useful via
 * history.replaceState (no new Next routes). This file is the SINGLE-WRITER
 * contract owned by A0: agents implement view components that consume
 * ViewProps and trigger navigate(); only A0 edits this file.
 */

export type ViewId =
  | "home" // Discover home (existing home-page v3)
  | "category" // 5-family category pages (params: id = family slug)
  | "genre" // genre page (params: family, id = genre slug)
  | "city" // city directory page (params: id = city slug)
  | "cities" // the full A–Z city directory
  | "search" // global search results (params: q, city, from, to)
  | "artist" // artist/organizer page (params: id)
  | "venue" // venue page (params: id)
  | "event" // event detail (existing EventScreen; params: slug)
  | "finished" // R3 §5.2: the FINISHED archive (lifecycle category + filters)
  | "map" // R3 §7: the geographic event map (modes upcoming/finished/all)
  | "account" // sign in / register (R4)
  | "myaccount" // My Account: favorites, alerts, watchlist, reminders (R4)
  | "passes" // My Tickets / My passes (existing)
  | "resale" // resale market (existing)
  | "giftcards" // R5
  | "vip" // R5
  | "deals" // R5
  | "sell" // R7 sell landing
  | "help" // help/get-started hub
  | "developer" // R9 developer ecosystem (public API docs surface)
  | "submit" // TH-CATALOG-INGEST-UX-01: public organizer/stakeholder submission hub
  | "organizer" // TH-EVENT-IMPORT-UX-01 (R4-LR02): the organizer Event Import & Correction Center
  | "portal"; // R8 client branded portal (params: id)

export interface ViewParams {
  /** primary target (family/genre/city/artist/venue/event slug, portal id) */
  id?: string;
  /** search query / genre family */
  q?: string;
  family?: string;
  city?: string;
  /** ISO date-range (search filter) */
  from?: string;
  to?: string;
  [key: string]: string | undefined;
}

/** Views receive exactly one navigation callback; they fetch their own data. */
export type NavigateFn = (view: ViewId, params?: ViewParams) => void;

export interface ViewProps {
  params: ViewParams;
  navigate: NavigateFn;
}
