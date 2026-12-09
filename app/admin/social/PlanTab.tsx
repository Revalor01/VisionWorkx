"use client";

import { useMemo, useState } from "react";
import type { SocialPlatform, SocialVideoProduct } from "@/lib/database.types";
import {
  MAX_POSTS_PER_WEEK,
  MAX_VIDEOS_PER_WEEK,
  PLANNER_PRODUCTS,
  TEXT_PLATFORMS,
  VIDEO_PLATFORMS,
  buildSlots,
  configProblem,
  monthWeeks,
  summarizeSlots,
  weekLabel,
  type PlanConfig,
} from "@/lib/social/monthPlan";

export interface PlannerInfo {
  brandName: string;
  connected: SocialPlatform[];
  videos: { id: string; product: SocialVideoProduct | null; notes: string | null; rawName: string; createdAt: string }[];
  covered: SocialVideoProduct[];
  coveredNames: string[];
  plans: { id: string; month: string; status: string; config: Partial<PlanConfig> }[];
}

const PRODUCT_LABEL: Record<string, string> = {
  visionworkx: "VisionWorkx",
  proactive: "Proactive",
  revalor_consulting: "Revalor Consulting",
  sanctum: "Sanctum",
  revalor: "Revalor (company-wide)",
};
const PLATFORM_LABEL: Record<SocialPlatform, string> = { facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" };
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function upcomingMonths(now = new Date()): { value: string; label: string }[] {
  return [0, 1, 2].map((i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
    return { value: d.toISOString().slice(0, 7), label: `${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCFullYear()}` };
  });
}

interface WeekResult { week: number; created: number; rejected: number; missing: number; videosMissing: number; skipped?: string; errors: string[] }

export default function PlanTab({ planner, plannerError }: { planner: PlannerInfo | null; plannerError?: string }) {
  const months = useMemo(() => upcomingMonths(), []);
  const [month, setMonth] = useState(months[0].value);

  if (plannerError) return <div className="bg-white border-2 border-[#B8860B] rounded-xl p-6 text-sm text-red-700">{plannerError}</div>;
  if (!planner) return <div className="bg-white border-2 border-[#B8860B] rounded-xl p-6 text-sm text-slate-600">The Revalor LLC brand wasn&apos;t found, so there is nothing to plan yet.</div>;

  return <PlanEditor key={month} planner={planner} month={month} months={months} setMonth={setMonth} />;
}

function PlanEditor({ planner, month, months, setMonth }: { planner: PlannerInfo; month: string; months: { value: string; label: string }[]; setMonth: (m: string) => void }) {
  const saved = planner.plans.find((p) => p.month === month);
  const available = PLANNER_PRODUCTS.filter((p) => !planner.covered.includes(p));

  const [products, setProducts] = useState<SocialVideoProduct[]>(saved?.config.products?.filter((p) => available.includes(p)) ?? available);
  const [platforms, setPlatforms] = useState<SocialPlatform[]>(saved?.config.platforms?.filter((p) => planner.connected.includes(p)) ?? planner.connected);
  const [postsPerWeek, setPostsPerWeek] = useState(saved?.config.postsPerWeek ?? 5);
  const [videosPerWeek, setVideosPerWeek] = useState(saved?.config.videosPerWeek ?? 1);
  const [themes, setThemes] = useState<Record<string, string>>(saved?.config.weekThemes ?? {});
  const [videoIds, setVideoIds] = useState<string[]>(saved?.config.videoAssetIds?.filter((id) => planner.videos.some((v) => v.id === id)) ?? planner.videos.map((v) => v.id));
  const [reuse, setReuse] = useState(saved?.config.reuseVideos ?? false);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [results, setResults] = useState<WeekResult[] | null>(null);

  const config: PlanConfig = { products, platforms, postsPerWeek, videosPerWeek, weekThemes: themes, videoAssetIds: videoIds, reuseVideos: reuse };
  const videoProducts = useMemo(() => Object.fromEntries(planner.videos.map((v) => [v.id, v.product])), [planner.videos]);
  const weeks = monthWeeks(month);
  const slots = buildSlots(config, month, videoProducts);
  const summary = summarizeSlots(slots);
  const problem = configProblem(config);

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  async function build() {
    setBusy(true);
    setError("");
    setResults(null);
    try {
      setProgress("Saving the plan…");
      const res = await fetch("/api/social/plan", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ month, config }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      const planId: string = body.plan.id;

      const out: WeekResult[] = [];
      const weeksWithSlots = weeks.filter((w) => summary.byWeek[w.index]);
      for (let i = 0; i < weeksWithSlots.length; i++) {
        const w = weeksWithSlots[i];
        setProgress(`Writing week ${i + 1} of ${weeksWithSlots.length} (${weekLabel(w)})…`);
        const r = await fetch(`/api/social/plan/${planId}/build`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ week: w.index }) });
        const rb = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(rb.error ?? `HTTP ${r.status}`);
        out.push(rb.result as WeekResult);
      }
      setResults(out);
      setProgress("");
    } catch (err) {
      setError((err as Error).message);
      setProgress("");
    } finally {
      setBusy(false);
    }
  }

  const card = "bg-white border-2 border-[#B8860B] rounded-xl p-4";
  const created = results?.reduce((n, r) => n + r.created, 0) ?? 0;

  return (
    <div className="space-y-4">
      <div className={card}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-bold text-[#1A3A5C]">Plan a month — {planner.brandName}</h2>
          <select value={month} onChange={(e) => setMonth(e.target.value)} disabled={busy} className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm">
            {months.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
          {saved && <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">Saved plan · {saved.status}</span>}
        </div>
        <p className="text-sm text-slate-500 mt-1">
          Every Revalor product except the Kids apps. Posts are written as scheduled <strong>drafts</strong> — nothing goes out until you approve it.
        </p>
        {planner.coveredNames.length > 0 && (
          <p className="text-xs text-amber-700 mt-2">A Renaissance campaign is running for {planner.coveredNames.join(", ")}, so the planner leaves {planner.coveredNames.length === 1 ? "it" : "them"} out.</p>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className={card}>
          <h3 className="font-semibold text-[#1A3A5C] mb-2">Products</h3>
          {PLANNER_PRODUCTS.map((p) => {
            const covered = planner.covered.includes(p);
            return (
              <label key={p} className={`flex items-center gap-2 text-sm py-1 ${covered ? "text-slate-400" : ""}`}>
                <input type="checkbox" disabled={busy || covered} checked={products.includes(p)} onChange={() => setProducts(toggle(products, p))} />
                {PRODUCT_LABEL[p]}{covered && " (campaign running)"}
              </label>
            );
          })}
          <p className="text-[11px] text-slate-400 mt-2">Chorebit, FeelFlow and MindBit are never part of this plan.</p>
        </div>

        <div className={card}>
          <h3 className="font-semibold text-[#1A3A5C] mb-2">Platforms</h3>
          {(Object.keys(PLATFORM_LABEL) as SocialPlatform[]).map((p) => {
            const connected = planner.connected.includes(p);
            return (
              <label key={p} className={`flex items-center gap-2 text-sm py-1 ${connected ? "" : "text-slate-400"}`}>
                <input type="checkbox" disabled={busy || !connected} checked={platforms.includes(p)} onChange={() => setPlatforms(toggle(platforms, p))} />
                {PLATFORM_LABEL[p]}{!connected && " (not connected)"}{connected && !TEXT_PLATFORMS.includes(p) && VIDEO_PLATFORMS.includes(p) && " — videos only"}
              </label>
            );
          })}
        </div>

        <div className={card}>
          <h3 className="font-semibold text-[#1A3A5C] mb-2">How much</h3>
          <label className="flex items-center justify-between text-sm py-1">Written posts per week
            <input type="number" min={0} max={MAX_POSTS_PER_WEEK} value={postsPerWeek} disabled={busy} onChange={(e) => setPostsPerWeek(Math.min(MAX_POSTS_PER_WEEK, Math.max(0, Number(e.target.value) || 0)))} className="w-16 border border-slate-300 rounded px-2 py-1 text-right" />
          </label>
          <label className="flex items-center justify-between text-sm py-1">Videos per week
            <input type="number" min={0} max={MAX_VIDEOS_PER_WEEK} value={videosPerWeek} disabled={busy} onChange={(e) => setVideosPerWeek(Math.min(MAX_VIDEOS_PER_WEEK, Math.max(0, Number(e.target.value) || 0)))} className="w-16 border border-slate-300 rounded px-2 py-1 text-right" />
          </label>
          <p className="text-[11px] text-slate-400 mt-2">Days already past are skipped. A short last week gets a share of these numbers.</p>
        </div>
      </div>

      <div className={card}>
        <h3 className="font-semibold text-[#1A3A5C] mb-1">Approved videos</h3>
        {planner.videos.length === 0 ? (
          <p className="text-sm text-slate-500">No approved videos yet. Open the Video tab, and press <strong>Approve this video</strong> on the ones you want. Video slots stay empty until you do.</p>
        ) : (
          <>
            <p className="text-xs text-slate-500 mb-2">Tick the videos for this month. They are placed in the order shown, one per video slot.</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {planner.videos.map((v) => (
                <label key={v.id} className="flex items-start gap-2 border border-slate-200 rounded-lg px-3 py-2 text-sm">
                  <input type="checkbox" className="mt-1" disabled={busy} checked={videoIds.includes(v.id)} onChange={() => setVideoIds(toggle(videoIds, v.id))} />
                  <span>
                    <span className="font-medium text-slate-700">{PRODUCT_LABEL[v.product ?? "revalor"]}</span>
                    <span className="block text-[11px] text-slate-400 font-mono break-all">{v.rawName}</span>
                    {v.notes && <span className="block text-[11px] text-slate-500">{v.notes.slice(0, 80)}</span>}
                  </span>
                </label>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm mt-3">
              <input type="checkbox" disabled={busy} checked={reuse} onChange={(e) => setReuse(e.target.checked)} />
              If I run out, reuse the picked videos instead of leaving slots empty
            </label>
          </>
        )}
      </div>

      <div className={card}>
        <h3 className="font-semibold text-[#1A3A5C] mb-2">The month</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                <th className="py-1 pr-3">Week</th><th className="pr-3">Posts</th><th className="pr-3">Videos</th><th>Theme for the week (optional)</th>
              </tr>
            </thead>
            <tbody>
              {weeks.map((w) => {
                const s = summary.byWeek[w.index];
                const weekVideos = slots.filter((x) => x.week === w.index && x.kind === "video");
                const filled = weekVideos.filter((x) => x.videoAssetId).length;
                return (
                  <tr key={w.index} className="border-b border-slate-100">
                    <td className="py-1.5 pr-3 whitespace-nowrap">{weekLabel(w)}</td>
                    <td className="pr-3">{s ? s.posts : <span className="text-slate-400">past</span>}</td>
                    <td className="pr-3">{s ? (s.videos ? `${filled} of ${s.videos}` : "0") : ""}</td>
                    <td>
                      <input
                        value={themes[String(w.index)] ?? ""}
                        disabled={busy || !s}
                        maxLength={120}
                        placeholder="e.g. free trial push"
                        onChange={(e) => setThemes({ ...themes, [String(w.index)]: e.target.value })}
                        className="w-full border border-slate-300 rounded px-2 py-1 text-sm disabled:bg-slate-50"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-slate-600 mt-3">
          <strong>{summary.posts}</strong> written posts and <strong>{summary.videos}</strong> video slots ({summary.videosFilled} filled).
          {summary.videos > summary.videosFilled && <span className="text-amber-700"> {summary.videos - summary.videosFilled} video {summary.videos - summary.videosFilled === 1 ? "slot has" : "slots have"} no approved video and will be left empty.</span>}
        </p>
      </div>

      {problem && <p className="text-sm text-amber-700">{problem}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={build}
          disabled={busy || !!problem || slots.length === 0}
          className="px-5 py-2.5 rounded-lg bg-[#1A3A5C] text-white text-sm font-semibold hover:bg-[#15304d] disabled:opacity-50"
        >
          {busy ? "Working…" : saved?.status === "built" ? "Write the month again" : "Build my month"}
        </button>
        {progress && <span className="text-sm text-slate-500">{progress}</span>}
        {slots.length === 0 && !problem && <span className="text-sm text-slate-500">Nothing left to plan in this month.</span>}
      </div>

      {results && (
        <div className={card}>
          <p className="font-semibold text-[#1A3A5C]">{created} drafts written.</p>
          <ul className="text-sm text-slate-600 mt-1 space-y-0.5">
            {results.map((r) => (
              <li key={r.week}>
                Week {r.week + 1}: {r.skipped ? r.skipped : `${r.created} written${r.rejected ? `, ${r.rejected} rejected by the banned-word check` : ""}${r.missing ? `, ${r.missing} the writer didn't return` : ""}${r.videosMissing ? `, ${r.videosMissing} video ${r.videosMissing === 1 ? "slot" : "slots"} empty` : ""}`}
                {r.errors.map((e, i) => <span key={i} className="block text-red-600 text-xs">{e}</span>)}
              </li>
            ))}
          </ul>
          <a href="/admin/social?tab=calendar" className="inline-block mt-3 text-sm font-semibold text-[#1A3A5C] underline">Open the Calendar to see the month</a>
        </div>
      )}
    </div>
  );
}
