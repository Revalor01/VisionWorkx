"use client";

import { useCallback, useEffect, useState } from "react";
import type { LogEntry } from "@/lib/social/postingLog";
import type { SocialBrand } from "@/lib/database.types";

const REFRESH_MS = 20_000;
type Filter = "all" | "posted" | "failed";

const PLATFORM_LABEL: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", linkedin: "LinkedIn" };

const stamp = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });

export default function PostingLog({ brands, brandId, days }: { brands: SocialBrand[]; brandId: string; days: number }) {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [counts, setCounts] = useState({ posted: 0, failed: 0 });
  const [filter, setFilter] = useState<Filter>("all");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const qs = new URLSearchParams({ days: String(days) });
    if (brandId) qs.set("brandId", brandId);
    try {
      const res = await fetch(`/api/social/posting-log?${qs}`, { cache: "no-store" });
      if (!res.ok) throw new Error((await res.json()).error ?? `HTTP ${res.status}`);
      const d = (await res.json()) as { entries: LogEntry[]; counts: { posted: number; failed: number }; fetchedAt: string };
      setEntries(d.entries);
      setCounts(d.counts);
      setUpdatedAt(d.fetchedAt);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [brandId, days]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, REFRESH_MS);
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVisible); };
  }, [load]);

  const brandName = (id: string) => brands.find((b) => b.id === id)?.name ?? "—";
  const shown = entries.filter((e) => filter === "all" || e.outcome === filter);

  return (
    <div className="bg-white border border-[#B8860B] rounded-xl">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-slate-200">
        <h3 className="font-semibold text-slate-800">Posting log</h3>
        <span className="flex items-center gap-1.5 text-xs text-slate-500">
          <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
          Live{updatedAt ? ` · checked ${new Date(updatedAt).toLocaleTimeString()}` : ""}
        </span>
        <div className="ml-auto flex gap-1">
          {([
            ["all", `All ${counts.posted + counts.failed}`],
            ["posted", `Succeeded ${counts.posted}`],
            ["failed", `Failed ${counts.failed}`],
          ] as [Filter, string][]).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setFilter(k)}
              className={`px-3 py-1 rounded-md text-sm font-medium ${filter === k ? "bg-[#1A3A5C] text-white" : "text-slate-500 hover:bg-slate-100"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {error && <div className="px-4 py-2 text-sm text-red-700 bg-red-50">{error}</div>}
      <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
        {shown.length === 0 && <p className="px-4 py-6 text-sm text-slate-400">No posts in this window.</p>}
        {shown.map((e) => (
          <div key={e.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
            <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${e.outcome === "posted" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
              {e.outcome === "posted" ? "Succeeded" : "Failed"}
            </span>
            <span className="shrink-0 w-48 text-slate-600 tabular-nums">{stamp(e.at)}</span>
            <span className="shrink-0 w-24 font-medium text-slate-700">{PLATFORM_LABEL[e.platform] ?? e.platform}</span>
            <span className="shrink-0 w-32 truncate text-slate-500">{brandName(e.brandId)}</span>
            <span className="min-w-0 flex-1 text-slate-700">
              <span className="block truncate">{e.text || "—"}</span>
              {e.reason && <span className="block text-red-700 break-words">{e.reason}</span>}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
