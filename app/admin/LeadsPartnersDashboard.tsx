"use client";

import { useState, useMemo, useEffect } from "react";
import { useOnChange } from "@/lib/hooks";
import { useRouter } from "next/navigation";
import { AdminProductPills } from "./AdminNavHeader";
import type { PartnerApplication, PartnerReferral, PartnerReferralStatus, PartnerStatus, PartnerTier } from "@/lib/database.types";

// VisionWorkx admin home: Partners and Referrals. Business leads live in Revalor
// Admin (/leads); don't add a leads view back here.

interface LeadsPartnersDashboardProps {
  initialPartners: PartnerApplication[];
  initialReferrals: PartnerReferral[];
}

const PARTNER_STATUS_STYLE: Record<PartnerStatus, { label: string; cls: string }> = {
  pending:  { label: "Pending Review", cls: "bg-amber-100 text-amber-700" },
  approved: { label: "Approved",       cls: "bg-green-100 text-green-700" },
  denied:   { label: "Denied",         cls: "bg-red-100 text-red-700" },
};

const PARTNER_TIER_STYLE: Record<PartnerTier, { label: string; cls: string }> = {
  tier_1: { label: "Tier 1 — High Value", cls: "bg-violet-100 text-violet-700" },
  tier_2: { label: "Tier 2 — Standard",   cls: "bg-sky-100 text-sky-700" },
  tier_3: { label: "Tier 3 — Entry",      cls: "bg-zinc-100 text-zinc-700" },
};

const PARTNER_REFERRAL_STATUS_STYLE: Record<PartnerReferralStatus, { label: string; cls: string }> = {
  submitted: { label: "Submitted", cls: "bg-zinc-100 text-zinc-700" },
  contacted: { label: "Contacted", cls: "bg-amber-100 text-amber-700" },
  converted: { label: "Converted", cls: "bg-green-100 text-green-700" },
  declined:  { label: "Declined",  cls: "bg-red-100 text-red-700" },
};


type Tab = "partners" | "referrals";

export default function LeadsPartnersDashboard({ initialPartners, initialReferrals }: LeadsPartnersDashboardProps) {
  const router = useRouter();
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [tab, setTab] = useState<Tab>("partners");

  // ── Partners state ─────────────────────────────────────────────
  const [partners, setPartners] = useState<PartnerApplication[]>(initialPartners);
  const [partnerStatusFilter, setPartnerStatusFilter] = useState<PartnerStatus | "all">("all");
  const [partnerTierFilter, setPartnerTierFilter] = useState<PartnerTier | "all">("all");
  const [updatingPartnerId, setUpdatingPartnerId] = useState<string | null>(null);
  const [partnerDecisionNotes, setPartnerDecisionNotes] = useState<Record<string, string>>({});
  const [partnersPage, setPartnersPage] = useState(1);
  const PARTNERS_PER_PAGE = 30;

  useOnChange(initialPartners, setPartners);
  useOnChange(JSON.stringify([partnerStatusFilter, partnerTierFilter]), () => setPartnersPage(1));

  async function handlePartnerDecision(applicationId: string, decision: "approved" | "denied") {
    setUpdatingPartnerId(applicationId);
    try {
      const res = await fetch("/api/admin/partners/decision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId, decision, notes: partnerDecisionNotes[applicationId] }),
      });
      if (res.ok) {
        setPartners((prev) =>
          prev.map((p) => (p.id === applicationId ? { ...p, status: decision } : p))
        );
        // Approving also generates the agreement server-side (agreement_terms,
        // agreement_generated_at) — refresh so the Agreement column reflects
        // that instead of the stale pre-approval values from initialPartners.
        router.refresh();
      }
    } finally {
      setUpdatingPartnerId(null);
    }
  }

  const filteredPartners = useMemo(() => {
    return partners.filter((p) => {
      if (partnerStatusFilter !== "all" && p.status !== partnerStatusFilter) return false;
      if (partnerTierFilter !== "all" && p.tier !== partnerTierFilter) return false;
      return true;
    });
  }, [partners, partnerStatusFilter, partnerTierFilter]);

  const partnersTotalPages = Math.max(1, Math.ceil(filteredPartners.length / PARTNERS_PER_PAGE));
  const paginatedPartners = useMemo(
    () => filteredPartners.slice((partnersPage - 1) * PARTNERS_PER_PAGE, partnersPage * PARTNERS_PER_PAGE),
    [filteredPartners, partnersPage]
  );

  function partnerUploadUrl(path: string): string {
    return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/partner-uploads/${path}`;
  }

  // ── Referrals state ────────────────────────────────────────────
  const [referrals, setReferrals] = useState<PartnerReferral[]>(initialReferrals);
  const [referralStatusFilter, setReferralStatusFilter] = useState<PartnerReferralStatus | "all">("all");
  const [updatingReferralId, setUpdatingReferralId] = useState<string | null>(null);
  const [referralsPage, setReferralsPage] = useState(1);
  const REFERRALS_PER_PAGE = 30;

  useOnChange(initialReferrals, setReferrals);
  useOnChange(referralStatusFilter, () => setReferralsPage(1));

  const partnersById = useMemo(() => new Map(partners.map((p) => [p.id, p])), [partners]);

  async function handleReferralStatusChange(referralId: string, status: PartnerReferralStatus) {
    setUpdatingReferralId(referralId);
    try {
      const res = await fetch("/api/admin/partners/referrals/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ referralId, status }),
      });
      if (res.ok) {
        setReferrals((prev) => prev.map((r) => (r.id === referralId ? { ...r, status } : r)));
        // Status change may also update the referring partner's bonus
        // discount server-side — refresh so Partners tab reflects it.
        router.refresh();
      }
    } finally {
      setUpdatingReferralId(null);
    }
  }

  const filteredReferrals = useMemo(() => {
    return referrals.filter((r) => referralStatusFilter === "all" || r.status === referralStatusFilter);
  }, [referrals, referralStatusFilter]);

  const referralsTotalPages = Math.max(1, Math.ceil(filteredReferrals.length / REFERRALS_PER_PAGE));
  const paginatedReferrals = useMemo(
    () => filteredReferrals.slice((referralsPage - 1) * REFERRALS_PER_PAGE, referralsPage * REFERRALS_PER_PAGE),
    [filteredReferrals, referralsPage]
  );

  // Auto-refresh — re-runs the server-side data fetch on an interval without
  // a full page reload, so the active tab and filters stay put.
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => router.refresh(), 15000);
    return () => clearInterval(interval);
  }, [autoRefresh, router]);

  return (
    <div className="min-h-screen bg-white">

      <div className="max-w-admin mx-auto px-4 sm:px-6 lg:px-10 py-8">
        <AdminProductPills />

        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-zinc-900">VisionWorkx Admin: Partners</h1>
            <p className="text-zinc-500 text-sm mt-1">Partner applications and partner referrals. Modules customers are under Modules.{" "}
              <a href="https://revalor-admin.vercel.app/leads" className="underline">Business leads are in Revalor Admin →</a>
            </p>
          </div>
          <button
            onClick={() => setAutoRefresh((v) => !v)}
            className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border transition-colors ${
              autoRefresh ? "border-green-300 bg-green-50 text-green-700" : "border-zinc-300 bg-white text-zinc-600 hover:text-zinc-800"
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${autoRefresh ? "bg-green-500 animate-pulse" : "bg-zinc-400"}`} />
            Auto-refresh {autoRefresh ? "on" : "off"}
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mb-6 bg-white border border-[#B8860B] rounded-xl p-1 w-full sm:w-fit overflow-x-auto">
          {(["partners", "referrals"] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3 sm:px-5 py-2 rounded-lg text-sm font-medium capitalize transition-colors shrink-0 ${
                tab === t
                  ? "bg-[#1A3A5C] text-white"
                  : "text-zinc-500 hover:text-[#1A3A5C]"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {/* ── Partners ── */}
        {tab === "partners" && (
          <div className="space-y-6">
            {/* Stat cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <StatCard label="Applications (filtered)" value={filteredPartners.length} />
              <StatCard
                label="Pending Review"
                value={partners.filter((p) => p.status === "pending").length}
                accent="blue"
              />
              <StatCard
                label="Approved"
                value={partners.filter((p) => p.status === "approved").length}
                accent="green"
              />
              <StatCard
                label="Tier 1 Partners"
                value={partners.filter((p) => p.tier === "tier_1" && p.status === "approved").length}
                accent="red"
              />
            </div>

            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
              <select
                value={partnerStatusFilter}
                onChange={(e) => setPartnerStatusFilter(e.target.value as PartnerStatus | "all")}
                className="border border-[#B8860B] rounded-xl px-4 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1A3A5C]/20"
              >
                <option value="all">All statuses</option>
                {(["pending", "approved", "denied"] as PartnerStatus[]).map((s) => (
                  <option key={s} value={s}>{PARTNER_STATUS_STYLE[s].label}</option>
                ))}
              </select>
              <select
                value={partnerTierFilter}
                onChange={(e) => setPartnerTierFilter(e.target.value as PartnerTier | "all")}
                className="border border-[#B8860B] rounded-xl px-4 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1A3A5C]/20"
              >
                <option value="all">All tiers</option>
                {(["tier_1", "tier_2", "tier_3"] as PartnerTier[]).map((t) => (
                  <option key={t} value={t}>{PARTNER_TIER_STYLE[t].label}</option>
                ))}
              </select>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl border border-[#B8860B] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-zinc-100">
                    <tr>
                      <Th>Business</Th>
                      <Th>Industry</Th>
                      <Th>Score</Th>
                      <Th>Tier</Th>
                      <Th>Discount</Th>
                      <Th>Budget / Reach / Referrals</Th>
                      <Th>Uploads</Th>
                      <Th>Status</Th>
                      <Th>Agreement</Th>
                      <Th>Decision</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {paginatedPartners.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="text-center py-12 text-zinc-500">
                          No partner applications yet.
                        </td>
                      </tr>
                    ) : (
                      paginatedPartners.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50 align-top">
                          <td className="px-4 py-3">
                            <div className="font-medium text-zinc-900">{p.business_name}</div>
                            <div className="text-xs text-zinc-500">{p.owner_name}</div>
                            <a href={`mailto:${p.email}`} className="text-xs text-green-600 hover:underline block">
                              {p.email}
                            </a>
                            <div className="text-xs text-zinc-500">{p.phone}</div>
                            {p.online_presence_url && (
                              <a
                                href={p.online_presence_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-green-600 hover:underline block max-w-[160px] truncate"
                                title={p.online_presence_url}
                              >
                                {p.online_presence_url.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                              </a>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-zinc-600">
                            {p.industry.replace(/_/g, " ")}
                            <div className="text-zinc-500 mt-1 max-w-[180px]">
                              {p.services_offered.join(", ")}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className="text-xs font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-700"
                              title={p.score_breakdown.map((s) => `${s.label}: ${s.points}`).join("\n")}
                            >
                              {p.total_score}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {p.tier && (
                              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${PARTNER_TIER_STYLE[p.tier].cls}`}>
                                {PARTNER_TIER_STYLE[p.tier].label}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-zinc-600">
                            {p.discount_percentage != null ? `${p.discount_percentage}%` : "—"}
                          </td>
                          <td className="px-4 py-3 text-xs text-zinc-600 whitespace-nowrap">
                            <div>{p.budget_range.replace(/_/g, " – $")}</div>
                            <div>{p.social_reach_range.replace(/_/g, " – ")} reach</div>
                            <div>{p.referral_network_size.replace(/_/g, " – ")} referrals</div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1 max-w-[140px]">
                              {p.logo_path && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={partnerUploadUrl(p.logo_path)}
                                  alt={`${p.business_name} logo`}
                                  className="w-10 h-10 rounded-lg object-contain border border-[#B8860B] bg-white"
                                />
                              )}
                              {p.photo_paths.map((path) => (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  key={path}
                                  src={partnerUploadUrl(path)}
                                  alt={`${p.business_name} photo`}
                                  className="w-10 h-10 rounded-lg object-cover border border-[#B8860B]"
                                />
                              ))}
                              {!p.logo_path && p.photo_paths.length === 0 && (
                                <span className="text-xs text-zinc-600">—</span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${PARTNER_STATUS_STYLE[p.status].cls}`}>
                              {PARTNER_STATUS_STYLE[p.status].label}
                            </span>
                            {p.reviewed_by && (
                              <div className="text-[10px] text-zinc-500 mt-1">
                                by {p.reviewed_by}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap">
                            {p.status !== "approved" ? (
                              <span className="text-zinc-600">—</span>
                            ) : p.agreement_accepted_at ? (
                              <span className="font-semibold text-green-600">
                                Accepted {new Date(p.agreement_accepted_at).toLocaleDateString()}
                              </span>
                            ) : p.agreement_terms ? (
                              <span className="font-semibold text-amber-600">Awaiting acceptance</span>
                            ) : (
                              <span className="text-zinc-500">Not generated</span>
                            )}
                          </td>
                          <td className="px-4 py-3 min-w-[180px]">
                            {p.status === "pending" ? (
                              <div className="space-y-2">
                                <textarea
                                  value={partnerDecisionNotes[p.id] ?? ""}
                                  onChange={(e) =>
                                    setPartnerDecisionNotes((prev) => ({ ...prev, [p.id]: e.target.value }))
                                  }
                                  placeholder="Notes (optional)"
                                  rows={2}
                                  className="w-full text-xs border border-[#B8860B] rounded-lg px-2 py-1.5 resize-none"
                                />
                                <div className="flex gap-2">
                                  <button
                                    onClick={() => handlePartnerDecision(p.id, "approved")}
                                    disabled={updatingPartnerId === p.id}
                                    className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-green-600 text-white hover:bg-green-700 disabled:opacity-50 transition-colors"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    onClick={() => handlePartnerDecision(p.id, "denied")}
                                    disabled={updatingPartnerId === p.id}
                                    className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-red-300 text-red-600 hover:bg-red-50 disabled:opacity-50 transition-colors"
                                  >
                                    Deny
                                  </button>
                                </div>
                              </div>
                            ) : (
                              p.admin_notes && (
                                <p className="text-xs text-zinc-500 max-w-[180px]">{p.admin_notes}</p>
                              )
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={partnersPage}
                totalPages={partnersTotalPages}
                onPrev={() => setPartnersPage((p) => Math.max(1, p - 1))}
                onNext={() => setPartnersPage((p) => Math.min(partnersTotalPages, p + 1))}
              />
            </div>
          </div>
        )}

        {/* ── Referrals ── */}
        {tab === "referrals" && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <StatCard label="Referrals (filtered)" value={filteredReferrals.length} />
              <StatCard
                label="Submitted"
                value={referrals.filter((r) => r.status === "submitted").length}
              />
              <StatCard
                label="Contacted"
                value={referrals.filter((r) => r.status === "contacted").length}
                accent="blue"
              />
              <StatCard
                label="Converted"
                value={referrals.filter((r) => r.status === "converted").length}
                accent="green"
              />
            </div>

            <select
              value={referralStatusFilter}
              onChange={(e) => setReferralStatusFilter(e.target.value as PartnerReferralStatus | "all")}
              className="border border-[#B8860B] rounded-xl px-4 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1A3A5C]/20"
            >
              <option value="all">All statuses</option>
              {(["submitted", "contacted", "converted", "declined"] as PartnerReferralStatus[]).map((s) => (
                <option key={s} value={s}>{PARTNER_REFERRAL_STATUS_STYLE[s].label}</option>
              ))}
            </select>

            <div className="bg-white rounded-2xl border border-[#B8860B] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-zinc-100">
                    <tr>
                      <Th>Referred Business</Th>
                      <Th>Referred By</Th>
                      <Th>Contact</Th>
                      <Th>Status</Th>
                      <Th>Submitted</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {paginatedReferrals.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="text-center py-12 text-zinc-500">
                          No referrals yet.
                        </td>
                      </tr>
                    ) : (
                      paginatedReferrals.map((r) => {
                        const referrer = partnersById.get(r.partner_application_id);
                        return (
                          <tr key={r.id} className="hover:bg-slate-50 align-top">
                            <td className="px-4 py-3">
                              <div className="font-medium text-zinc-900">{r.referred_business_name}</div>
                              {r.notes && <div className="text-xs text-zinc-500 max-w-[200px]">{r.notes}</div>}
                            </td>
                            <td className="px-4 py-3 text-xs text-zinc-600">
                              {referrer ? (
                                <>
                                  <div className="font-medium text-zinc-900">{referrer.business_name}</div>
                                  {referrer.tier && (
                                    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap ${PARTNER_TIER_STYLE[referrer.tier].cls}`}>
                                      {PARTNER_TIER_STYLE[referrer.tier].label}
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span className="text-zinc-600">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs text-zinc-600">
                              {r.referred_contact_name && <div>{r.referred_contact_name}</div>}
                              {r.referred_email && <div className="text-zinc-500">{r.referred_email}</div>}
                              {r.referred_phone && <div className="text-zinc-500">{r.referred_phone}</div>}
                            </td>
                            <td className="px-4 py-3">
                              <select
                                value={r.status}
                                disabled={updatingReferralId === r.id}
                                onChange={(e) => handleReferralStatusChange(r.id, e.target.value as PartnerReferralStatus)}
                                className="text-xs border border-[#B8860B] rounded-lg px-2 py-1 bg-white disabled:opacity-50"
                              >
                                {(["submitted", "contacted", "converted", "declined"] as PartnerReferralStatus[]).map((s) => (
                                  <option key={s} value={s}>{PARTNER_REFERRAL_STATUS_STYLE[s].label}</option>
                                ))}
                              </select>
                            </td>
                            <td className="px-4 py-3 text-xs text-zinc-600 whitespace-nowrap">
                              {new Date(r.created_at).toLocaleDateString()}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={referralsPage}
                totalPages={referralsTotalPages}
                onPrev={() => setReferralsPage((p) => Math.max(1, p - 1))}
                onNext={() => setReferralsPage((p) => Math.min(referralsTotalPages, p + 1))}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string | number;
  sub?: string;
  accent?: "green" | "blue" | "red";
}) {
  return (
    <div className="bg-white rounded-2xl border border-[#B8860B] p-5">
      <p className="text-xs text-zinc-500 mb-1">{label}</p>
      <p className={`text-2xl font-bold ${
        accent === "green" ? "text-green-600" :
        accent === "blue" ? "text-blue-600" :
        accent === "red" ? "text-red-600" :
        "text-zinc-900"
      }`}>
        {value}
      </p>
      {sub && <p className="text-xs text-zinc-500 mt-0.5">{sub}</p>}
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
      {children}
    </th>
  );
}

function Pagination({
  page,
  totalPages,
  onPrev,
  onNext,
}: {
  page: number;
  totalPages: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex items-center justify-between px-4 py-3 border-t border-zinc-100">
      <button
        onClick={onPrev}
        disabled={page <= 1}
        className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#B8860B] text-zinc-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        ← Prev
      </button>
      <span className="text-xs text-zinc-500">
        Page {page} of {totalPages}
      </span>
      <button
        onClick={onNext}
        disabled={page >= totalPages}
        className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#B8860B] text-zinc-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        Next →
      </button>
    </div>
  );
}
