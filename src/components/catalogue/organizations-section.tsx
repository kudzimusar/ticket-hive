"use client";

/**
 * Catalogue section 2 — Organizations & prospects.
 * Searchable/filterable directory (query, sector, market, lead stage,
 * priority) with a full profile drawer: identity, sources, contacts, linked
 * series, outreach activity, next action, rights/authorization state and the
 * private-demo shortcut (a callback the integration lead / Agent G wire —
 * never a navigation to a live commerce surface). This is a prospect CRM
 * distinct from the corporate-clients console: `linked_client_id` renders the
 * explicit relationship when an org has graduated, never a silent write.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ExternalLink, Loader2, Mail, Phone, RefreshCw, Search, Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import {
  CountBadge, EmptyState, ErrorState, EvidencePill, FieldRow, LoadingRows,
  MarketPill, Pill, ScrollBox, SectionHeader, asText, prettifyEnum,
  useCatalogue, COUNTRY_OPTIONS, LEAD_STAGE_OPTIONS, SECTOR_OPTIONS,
} from "@/components/catalogue/kit";
import {
  catalogClient, type OrganizationProfile, type OrganizationSummary,
} from "@/lib/catalog-client";

const PRIORITY_OPTIONS = ["HIGH", "MEDIUM", "LOW"] as const;

function LeadStagePill({ value }: { value: string }) {
  const tone =
    value === "QUALIFIED" ? "ok" : value === "CONTACTED" ? "gold" : "neutral";
  return <Pill tone={tone} title={value}>{prettifyEnum(value)}</Pill>;
}

function PriorityPill({ value }: { value: string }) {
  const tone = value === "HIGH" ? "warn" : "neutral";
  return <Pill tone={tone} title={`Priority: ${value}`}>{value}</Pill>;
}

/* ---------------- directory row (mobile stacked card) ---------------- */

function OrgCard({ org, onOpen }: { org: OrganizationSummary; onOpen: (id: string) => void }) {
  return (
    <Card className="border-th-line bg-th-surface">
      <CardContent className="p-3.5">
        <button
          type="button"
          onClick={() => onOpen(org.external_id)}
          className="w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          aria-label={`Open organization record ${org.name}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-th-ink">{org.name}</p>
              <p className="font-mono text-[10px] text-th-faint">{org.external_id} · {prettifyEnum(org.org_type)}</p>
            </div>
            <PriorityPill value={org.priority} />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <LeadStagePill value={org.lead_stage} />
            <MarketPill value={org.market_scope} />
            <EvidencePill value={org.evidence_class} />
          </div>
          <p className="mt-2 text-xs text-th-muted">
            {asText(org.city)} · {org.country} · {org.series_count} series · {org.contact_count} contacts
          </p>
        </button>
      </CardContent>
    </Card>
  );
}

/* ---------------- the section ---------------- */

export function OrganizationsSection() {
  const { role, token, onToast, onOpenDemoCandidate } = useCatalogue();

  const [orgs, setOrgs] = useState<OrganizationSummary[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  // filters
  const [query, setQuery] = useState("");
  const [sector, setSector] = useState<string>("ALL");
  const [market, setMarket] = useState<string>("ALL");
  const [stage, setStage] = useState<string>("ALL");
  const [priority, setPriority] = useState<string>("ALL");

  // detail drawer
  const [openId, setOpenId] = useState<string | null>(null);
  const [profile, setProfile] = useState<OrganizationProfile | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await catalogClient.organizations(
        { query: query.trim() || undefined, sector, market, stage },
        { role, token },
      );
      setOrgs(d.organizations);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [query, sector, market, stage, role, token]);

  useEffect(() => {
    void load();
  }, [load]);

  // priority refines client-side (server filters query/sector/market/stage)
  const visible = useMemo(() => {
    if (!orgs) return null;
    if (priority === "ALL") return orgs;
    return orgs.filter((o) => o.priority === priority);
  }, [orgs, priority]);

  const openProfile = useCallback(async (id: string) => {
    setOpenId(id);
    setProfile(null);
    setProfileBusy(true);
    try {
      setProfile(await catalogClient.organization(id, { role, token }));
    } catch {
      setProfile(null);
      onToast?.("Organization record could not be loaded.");
    } finally {
      setProfileBusy(false);
    }
  }, [role, token, onToast]);

  const demoShortcut = useCallback(
    (candidate: { external_id: string; candidate_title: string }) => {
      if (onOpenDemoCandidate) {
        onOpenDemoCandidate(candidate);
      } else {
        onToast?.(
          "Demo Studio wiring pending — the private-demo shortcut is an integration slot for the Demo Studio module.",
        );
      }
    },
    [onOpenDemoCandidate, onToast],
  );

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Directory"
        title="Organizations & prospects"
        description="Researched promoters, foundations, associations and venue operators with observed contact evidence and honest lead stages. Distinct from corporate clients — a graduated organization shows its linked client record explicitly."
      />

      {/* filter bar */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="grid grid-cols-1 gap-3 p-3.5 sm:grid-cols-2 xl:grid-cols-6">
          <div className="relative sm:col-span-2">
            <Label htmlFor="org-query" className="sr-only">Search organizations</Label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-th-faint" aria-hidden />
            <Input
              id="org-query"
              className="pl-9"
              placeholder="Search name, legal name, city…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="org-sector" className="sr-only">Sector</Label>
            <Select value={sector} onValueChange={setSector}>
              <SelectTrigger id="org-sector" className="w-full">
                <SelectValue placeholder="Sector" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All sectors</SelectItem>
                {SECTOR_OPTIONS.map((s) => (
                  <SelectItem key={s} value={s}>{prettifyEnum(s)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="org-market" className="sr-only">Market</Label>
            <Select value={market} onValueChange={setMarket}>
              <SelectTrigger id="org-market" className="w-full">
                <SelectValue placeholder="Market" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All markets</SelectItem>
                {COUNTRY_OPTIONS.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="org-stage" className="sr-only">Lead stage</Label>
            <Select value={stage} onValueChange={setStage}>
              <SelectTrigger id="org-stage" className="w-full">
                <SelectValue placeholder="Lead stage" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All stages</SelectItem>
                {LEAD_STAGE_OPTIONS.map((s) => (
                  <SelectItem key={s} value={s}>{prettifyEnum(s)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="org-priority" className="sr-only">Priority</Label>
            <Select value={priority} onValueChange={setPriority}>
              <SelectTrigger id="org-priority" className="w-full">
                <SelectValue placeholder="Priority" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All priorities</SelectItem>
                {PRIORITY_OPTIONS.map((p) => (
                  <SelectItem key={p} value={p}>{p}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* list */}
      {loading ? (
        <LoadingRows rows={6} label="Loading organizations" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void load()} />
      ) : !visible || visible.length === 0 ? (
        <EmptyState
          title="No organizations match"
          message="Adjust the search or filters, or accept a workbook import to populate the registry."
        />
      ) : (
        <>
          <div className="flex items-center justify-between px-1">
            <p className="text-xs text-th-faint">
              {visible.length} organization{visible.length === 1 ? "" : "s"} · directory rows are research records
            </p>
            <CountBadge n={visible.length} />
          </div>

          {/* desktop table */}
          <Card className="hidden border-th-line bg-th-surface md:block">
            <CardContent className="p-0">
              <ScrollBox>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">Organization</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Sector</TableHead>
                      <TableHead>Location</TableHead>
                      <TableHead>Stage</TableHead>
                      <TableHead>Priority</TableHead>
                      <TableHead className="pr-4 text-right">Series</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visible.map((o) => (
                      <TableRow
                        key={o.external_id}
                        className="cursor-pointer"
                        onClick={() => void openProfile(o.external_id)}
                      >
                        <TableCell className="pl-4">
                          <button
                            type="button"
                            className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill rounded"
                            onClick={(e) => { e.stopPropagation(); void openProfile(o.external_id); }}
                            aria-label={`Open ${o.name} record`}
                          >
                            <p className="font-medium text-th-ink">{o.name}</p>
                            <p className="font-mono text-[10px] text-th-faint">{o.external_id}</p>
                          </button>
                        </TableCell>
                        <TableCell className="text-[13px] text-th-muted">{prettifyEnum(o.org_type)}</TableCell>
                        <TableCell className="text-[13px] text-th-muted">{prettifyEnum(o.sector)}</TableCell>
                        <TableCell className="text-[13px] text-th-muted">{asText(o.city)} · {o.country}</TableCell>
                        <TableCell><LeadStagePill value={o.lead_stage} /></TableCell>
                        <TableCell><PriorityPill value={o.priority} /></TableCell>
                        <TableCell className="pr-4 text-right font-mono tabular-nums text-th-muted">{o.series_count}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollBox>
            </CardContent>
          </Card>

          {/* mobile stacked cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {visible.map((o) => (
              <OrgCard key={o.external_id} org={o} onOpen={(id) => void openProfile(id)} />
            ))}
          </div>
        </>
      )}

      {/* profile drawer */}
      <Sheet open={openId !== null} onOpenChange={(open) => { if (!open) setOpenId(null); }}>
        <SheetContent
          side="right"
          className="w-full border-th-line bg-th-bg p-0 sm:max-w-lg overflow-y-auto thin-scrollbar"
        >
          <SheetHeader className="space-y-1 border-b border-th-line p-4">
            <SheetTitle className="text-lg text-th-ink">
              {profile?.organization.name ?? openId ?? "Organization"}
            </SheetTitle>
            <SheetDescription className="text-xs text-th-faint">
              Prospect record — research observations only; no relationship is claimed the data does not evidence.
            </SheetDescription>
          </SheetHeader>

          {profileBusy ? (
            <div className="p-4">
              <LoadingRows rows={6} label="Loading organization profile" />
            </div>
          ) : profile ? (
            <div className="space-y-4 p-4">
              {/* identity */}
              <section aria-labelledby="org-identity">
                <h3 id="org-identity" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">Identity</h3>
                <FieldRow label="External ID">{profile.organization.external_id}</FieldRow>
                <FieldRow label="Legal name">{asText(profile.organization.legal_name)}</FieldRow>
                <FieldRow label="Type / sector">{prettifyEnum(profile.organization.org_type)} · {prettifyEnum(profile.organization.sector)}</FieldRow>
                <FieldRow label="Location">{asText(profile.organization.city)} · {profile.organization.country}</FieldRow>
                <FieldRow label="Market scope"><MarketPill value={profile.organization.market_scope} /></FieldRow>
                <FieldRow label="Lead stage"><LeadStagePill value={profile.organization.lead_stage} /></FieldRow>
                <FieldRow label="Evidence"><EvidencePill value={profile.organization.evidence_class} /></FieldRow>
                {profile.aliases.length > 0 ? (
                  <div className="mt-2 rounded-lg border border-th-warn/30 bg-th-warn/10 p-2.5 text-xs text-th-warn">
                    Alias review: {profile.aliases.map((a) => `${a.name} (${a.external_id})`).join(", ")} — flagged for a reviewer merge decision, never auto-merged.
                  </div>
                ) : null}
                {profile.organization.linked_client_id ? (
                  <div className="mt-2 rounded-lg border border-th-ok/30 bg-th-ok/10 p-2.5 text-xs text-th-ok">
                    Qualified relationship: linked to corporate client {profile.organization.linked_client_name ?? profile.organization.linked_client_id} — managed in the Clients console.
                  </div>
                ) : null}
              </section>

              <Separator className="bg-th-line" />

              {/* contacts — published channels only */}
              <section aria-labelledby="org-contacts">
                <h3 id="org-contacts" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">
                  Contacts ({profile.contacts.length})
                </h3>
                {profile.contacts.length === 0 ? (
                  <p className="text-xs text-th-muted">No published contact channels observed. Nothing is inferred.</p>
                ) : (
                  <ul className="space-y-2">
                    {profile.contacts.map((c) => (
                      <li key={c.external_id} className="rounded-lg border border-th-line bg-th-surface p-2.5">
                        <p className="text-sm text-th-ink">{c.contact_point}</p>
                        {c.role ? <p className="text-xs text-th-muted">{c.role}</p> : null}
                        <div className="mt-1 space-y-0.5 text-xs text-th-muted">
                          {c.public_email ? (
                            <p className="flex items-center gap-1.5">
                              <Mail className="h-3 w-3 text-th-faint" aria-hidden />
                              <span className="font-mono">{c.public_email}</span>
                            </p>
                          ) : null}
                          {c.public_phone ? (
                            <p className="flex items-center gap-1.5">
                              <Phone className="h-3 w-3 text-th-faint" aria-hidden />
                              <span className="font-mono">{c.public_phone}</span>
                            </p>
                          ) : null}
                        </div>
                        <p className="mt-1 font-mono text-[10px] text-th-faint">
                          {prettifyEnum(c.evidence)} · {c.source_id}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <Separator className="bg-th-line" />

              {/* linked series */}
              <section aria-labelledby="org-events">
                <h3 id="org-events" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">
                  Event series ({profile.events.length})
                </h3>
                {profile.events.length === 0 ? (
                  <p className="text-xs text-th-muted">No linked series observed for this organization yet.</p>
                ) : (
                  <ScrollBox>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Series</TableHead>
                          <TableHead className="text-right">Editions</TableHead>
                          <TableHead className="text-right">Prospective</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {profile.events.map((s) => (
                          <TableRow key={s.external_id}>
                            <TableCell>
                              <p className="text-[13px] font-medium text-th-ink">{s.name}</p>
                              <p className="font-mono text-[10px] text-th-faint">{s.external_id} · {prettifyEnum(s.entity_type)}</p>
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums text-th-muted">{s.edition_count}</TableCell>
                            <TableCell className="text-right font-mono tabular-nums text-th-muted">{s.prospective_editions}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </ScrollBox>
                )}
              </section>

              <Separator className="bg-th-line" />

              {/* outreach activity + next action */}
              <section aria-labelledby="org-outreach">
                <h3 id="org-outreach" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">
                  Outreach activity ({profile.outreach.length})
                </h3>
                {profile.next_action ? (
                  <div className="mb-2 rounded-lg border border-th-line bg-th-sunken p-2.5 text-xs text-th-muted">
                    <span className="font-semibold text-th-ink">Next action (planned, not performed): </span>
                    {profile.next_action}
                  </div>
                ) : null}
                {profile.outreach.length === 0 ? (
                  <p className="text-xs text-th-muted">
                    No outreach recorded. This organization is {profile.organization.lead_stage === "UNCONTACTED" ? "uncontacted" : `at stage ${prettifyEnum(profile.organization.lead_stage)}`} — the UI never claims contact the data lacks.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {profile.outreach.map((r) => (
                      <li key={r.external_id} className="rounded-lg border border-th-line bg-th-surface p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] text-th-faint">{r.external_id}</span>
                          <Pill tone={r.status === "UNCONTACTED" ? "neutral" : "gold"}>{prettifyEnum(r.status)}</Pill>
                        </div>
                        <p className="mt-1 text-xs text-th-muted">{asText(r.summary)}</p>
                        <p className="mt-0.5 font-mono text-[10px] text-th-faint">
                          {asText(r.channel ? prettifyEnum(r.channel) : null)} · {asText(r.last_activity_at)} · owner {asText(r.owner)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <Separator className="bg-th-line" />

              {/* rights & authorization */}
              <section aria-labelledby="org-rights">
                <h3 id="org-rights" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">Rights &amp; authorization</h3>
                {profile.rights.length === 0 && profile.authorizations.length === 0 ? (
                  <p className="text-xs text-th-muted">
                    No recorded rights or organizer authorization. Media reuse is blocked by default — this is a displayed limitation, not a silent fallback.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {profile.rights.map((r) => (
                      <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg border border-th-line bg-th-surface p-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-xs text-th-ink">{r.asset_kind} — {r.subject_label}</p>
                          <p className="font-mono text-[10px] text-th-faint">{asText(r.evidence)} · {asText(r.expires_at)}</p>
                        </div>
                        <Pill tone={r.rights_status === "PERMITTED" ? "ok" : r.rights_status === "RESTRICTED" ? "danger" : "warn"}>
                          {prettifyEnum(r.rights_status)}
                        </Pill>
                      </div>
                    ))}
                    {profile.authorizations.map((a) => (
                      <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg border border-th-line bg-th-surface p-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-xs text-th-ink">Authorization — {a.scope}</p>
                          <p className="font-mono text-[10px] text-th-faint">{asText(a.granted_at)} · {asText(a.granted_by)}</p>
                        </div>
                        <Pill tone={a.status === "VERIFIED" ? "ok" : a.status === "NONE" ? "neutral" : "gold"}>
                          {prettifyEnum(a.status)}
                        </Pill>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <Separator className="bg-th-line" />

              {/* sources */}
              <section aria-labelledby="org-sources">
                <h3 id="org-sources" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">
                  Sources ({profile.sources.length})
                </h3>
                <ul className="space-y-1.5">
                  {profile.sources.map((s) => (
                    <li key={s.external_id} className="flex items-center justify-between gap-2 rounded-lg border border-th-line bg-th-surface p-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-xs text-th-ink">{s.source_name}</p>
                        <p className="font-mono text-[10px] text-th-faint">
                          {s.external_id} · {prettifyEnum(s.source_type)} · reliability {s.reliability}
                        </p>
                      </div>
                      <Pill tone={s.reliability === "HIGH" ? "ok" : s.reliability === "MEDIUM" ? "info" : "warn"}>{s.reliability}</Pill>
                    </li>
                  ))}
                </ul>
                <p className="mt-1.5 text-[10px] text-th-faint">
                  URLs render as text only (formula-injection defense); follow links only via the sources registry.
                </p>
              </section>

              {/* private demo shortcut — integration slot */}
              <section aria-labelledby="org-demo">
                <h3 id="org-demo" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">Private demo</h3>
                {profile.demo_candidates.length === 0 ? (
                  <p className="text-xs text-th-muted">No demo candidates prepared for this organization.</p>
                ) : (
                  <div className="space-y-2">
                    {profile.demo_candidates.map((c) => (
                      <div key={c.external_id} className="flex items-center justify-between gap-2 rounded-lg border border-th-line bg-th-surface p-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-xs text-th-ink">{c.candidate_title}</p>
                          <p className="font-mono text-[10px] text-th-faint">{c.external_id} · {prettifyEnum(c.demo_status)}</p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => demoShortcut({ external_id: c.external_id, candidate_title: c.candidate_title })}
                        >
                          <Sparkles className="mr-1.5 h-3.5 w-3.5 text-th-gold" aria-hidden />
                          Open in Demo Studio
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <p className="pb-2 text-[10px] text-th-faint">
                Record {profile.organization.external_id} · source {profile.organization.source_id} ·
                {" "}{profile.organization.source_system}
              </p>
            </div>
          ) : (
            <div className="p-4">
              <EmptyState title="Record unavailable" message="The organization profile could not be loaded. Close and retry." />
            </div>
          )}
        </SheetContent>
      </Sheet>

      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={() => void load()}>
          {loading ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden />}
          Refresh directory
        </Button>
      </div>
      <p className="px-1 text-xs text-th-faint">
        <ExternalLink className="mr-1 inline h-3 w-3 align-[-1px]" aria-hidden />
        Contact evidence is public-domain published channels only — never scraped personal data.
      </p>
    </div>
  );
}
