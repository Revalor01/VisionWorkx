"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { SocialPlatform, SocialVideoProduct } from "@/lib/database.types";
import type { CampaignPost, CampaignWindow } from "@/lib/social/campaignPosts";
import type { DraftPost } from "@/lib/social/monthPlanBuild";
import { fallbackVideos, restsUntil } from "@/lib/social/videoUsage";
import { QUICK_PLATFORMS, pickQuickVideo, quickPostPlatforms } from "@/lib/social/quickPost";
import MonthGrid, { type GridItem } from "./MonthGrid";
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
  videos: { id: string; product: SocialVideoProduct | null; notes: string | null; rawName: string; createdAt: string; series: boolean; lastUsedAt: string | null; uses: number }[];
  /** Approved videos that can't be offered, with the reason. */
  hiddenVideos: { name: string; reason: string }[];
  /** Part 1's id → Part 2's id for the approved 2-part series. */
  part2ById: Record<string, string>;
  /** Live or upcoming campaigns with Social included. */
  windows: CampaignWindow[];
  /** Posts campaigns already scheduled, across the months that can be planned. */
  campaignPosts: CampaignPost[];
  /** Drafts written from saved plans, across the same months. */
  drafts: DraftPost[];
  plans: { id: string; month: string; status: string; config: Partial<PlanConfig> }[];
}

const PRODUCT_LABEL: Record<string, string> = {
  visionworkx: "VisionWorkx",
  proactive: "Proactive",
  revalor_consulting: "Revalor Consulting",
  revalor_hub: "Revalor Hub",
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
  // What's been set up for each month so far this visit, so switching months (or tabs) doesn't throw the settings away.
  const memory = useRef<Record<string, PlanConfig>>({});

  if (plannerError) return <div className="bg-white border-2 border-[#B8860B] rounded-xl p-6 text-sm text-red-700">{plannerError}</div>;
  if (!planner) return <div className="bg-white border-2 border-[#B8860B] rounded-xl p-6 text-sm text-slate-600">The Revalor LLC brand wasn&apos;t found, so there is nothing to plan yet.</div>;

  return <PlanEditor key={month} planner={planner} month={month} months={months} setMonth={setMonth} recall={(m) => memory.current[m]} remember={(m, c) => { memory.current[m] = c; }} />;
}

function PlanEditor({ planner, month, months, setMonth, recall, remember }: { planner: PlannerInfo; month: string; months: { value: string; label: string }[]; setMonth: (m: string) => void; recall: (month: string) => PlanConfig | undefined; remember: (month: string, config: PlanConfig) => void }) {
  const saved = planner.plans.find((p) => p.month === month);
  // Settings from earlier in this visit win over the saved plan, which wins over the defaults.
  const mem = recall(month);
  const [products, setProducts] = useState<SocialVideoProduct[]>(mem?.products ?? saved?.config.products?.filter((p) => PLANNER_PRODUCTS.includes(p)) ?? [...PLANNER_PRODUCTS]);
  const [includeCampaign, setIncludeCampaign] = useState(mem?.includeCampaignProducts ?? saved?.config.includeCampaignProducts ?? false);
  const [platforms, setPlatforms] = useState<SocialPlatform[]>(mem?.platforms ?? saved?.config.platforms?.filter((p) => planner.connected.includes(p)) ?? planner.connected);
  const [postsPerWeek, setPostsPerWeek] = useState(mem?.postsPerWeek ?? saved?.config.postsPerWeek ?? 5);
  const [videosPerWeek, setVideosPerWeek] = useState(mem?.videosPerWeek ?? saved?.config.videosPerWeek ?? 1);
  const [themes, setThemes] = useState<Record<string, string>>(mem?.weekThemes ?? saved?.config.weekThemes ?? {});
  // New plans start with the fresh videos ticked (never used in a post); ones already used are there to tick by hand.
  const [videoIds, setVideoIds] = useState<string[]>(mem?.videoAssetIds ?? saved?.config.videoAssetIds?.filter((id) => planner.videos.some((v) => v.id === id)) ?? planner.videos.filter((v) => !v.lastUsedAt).map((v) => v.id));
  const [fillOthers, setFillOthers] = useState(mem?.fillWithOthers ?? saved?.config.fillWithOthers ?? true);
  const [reuse, setReuse] = useState(mem?.reuseVideos ?? saved?.config.reuseVideos ?? false);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [results, setResults] = useState<WeekResult[] | null>(null);
  const [planId, setPlanId] = useState<string | null>(saved?.id ?? null);
  const [drafts, setDrafts] = useState(planner.drafts);
  const [confirm, setConfirm] = useState<"approve" | "pull" | null>(null);
  const [released, setReleased] = useState<{ scheduled: number; waitingForImage: number; held: { id: string; reason: string }[] } | null>(null);
  const [pulledBack, setPulledBack] = useState<number | null>(null);

  const config: PlanConfig = { products, platforms, postsPerWeek, videosPerWeek, weekThemes: themes, videoAssetIds: videoIds, reuseVideos: reuse, includeCampaignProducts: includeCampaign, fillWithOthers: fillOthers };
  useEffect(() => {
    remember(month, config);
  });
  const videoProducts = useMemo(() => Object.fromEntries(planner.videos.map((v) => [v.id, v.product])), [planner.videos]);
  const weeks = monthWeeks(month);
  const monthCampaignPosts = planner.campaignPosts.filter((p) => p.at.startsWith(month));
  const monthDrafts = drafts.filter((d) => d.at.startsWith(month) && (!planId || d.planId === planId));
  const slots = buildSlots(config, month, videoProducts, new Date(), { windows: planner.windows, posts: monthCampaignPosts.map((p) => ({ at: p.at, platform: p.platform })) }, planner.part2ById, fallbackVideos(planner.videos, videoIds));
  // A week that already has written drafts shows them instead of planned spots (the builder never rewrites it).
  const writtenWeeks = new Set(monthDrafts.map((d) => Math.floor((Number(d.at.slice(8, 10)) - 1) / 7)));
  const videoName = (id: string | null) => planner.videos.find((v) => v.id === id)?.rawName ?? "";
  const gridItems: GridItem[] = [
    ...monthCampaignPosts.map((p): GridItem => ({ id: `c-${p.id}`, at: p.at, kind: "campaign", platform: p.platform, title: p.hook || p.caption, sub: p.campaignName })),
    ...monthDrafts.map(
      (d): GridItem => ({
        id: `d-${d.id}`,
        at: d.at,
        kind: d.status === "draft" ? "draft" : d.status === "posted" ? "posted" : "scheduled",
        platform: d.platform,
        title: d.hook || d.caption,
        sub: `${PRODUCT_LABEL[d.product ?? "revalor"]}${d.videoAssetId ? " · video" : ""} · ${d.status}`,
        movable: d.status !== "posted" && d.status !== "failed",
      }),
    ),
    ...slots
      .filter((s) => !writtenWeeks.has(s.week))
      .map((s, i): GridItem =>
        s.kind === "video"
          ? s.videoAssetId
            ? { id: `v-${i}`, at: s.at, kind: "video", platform: s.platform, title: s.part ? `${PRODUCT_LABEL[s.product]} · Part ${s.part}/2` : PRODUCT_LABEL[s.product], sub: s.part === 2 ? "series" : videoName(s.videoAssetId) }
            : { id: `v-${i}`, at: s.at, kind: "video-empty", platform: s.platform, title: "Needs an approved video" }
          : { id: `p-${i}`, at: s.at, kind: "planned", platform: s.platform, title: PRODUCT_LABEL[s.product], sub: "not written yet" },
      ),
  ];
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
      setPlanId(planId);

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

  async function moveDraft(itemId: string, newAt: string) {
    const contentId = itemId.replace(/^d-/, "");
    setError("");
    try {
      const res = await fetch(`/api/social/content/${contentId}/reschedule`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scheduledAt: new Date(newAt).toISOString() }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setDrafts((prev) => prev.map((d) => (d.id === contentId ? { ...d, at: body.scheduledAt } : d)));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function runPlanAction(kind: "approve" | "pull") {
    if (!planId) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/social/plan/${planId}/${kind === "approve" ? "approve" : "pull-back"}`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      if (kind === "approve") setReleased(body.result);
      else setPulledBack(body.result.pulledBack);
      setConfirm(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const draftCount = monthDrafts.filter((d) => d.status === "draft").length;
  const liveCount = monthDrafts.filter((d) => d.status === "scheduled" || d.status === "approved").length;
  const postedCount = monthDrafts.filter((d) => d.status === "posted").length;

  const card = "bg-white border-2 border-[#B8860B] rounded-xl p-4";
  const created = results?.reduce((n, r) => n + r.created, 0) ?? 0;

  return (
    <div className="space-y-4">
      <QuickPost planner={planner} card={card} />
      <div className={card}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-bold text-[#1A3A5C]">Plan a month — {planner.brandName}</h2>
          <select value={month} onChange={(e) => setMonth(e.target.value)} disabled={busy} className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm">
            {months.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
          {saved && <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">Saved plan · {saved.status}</span>}
        </div>
        <p className="text-sm text-slate-500 mt-1">
          While a month is written, the daily autopilot skips {planner.brandName} so nothing doubles up. Every Revalor product except the Kids apps. Posts are written as scheduled <strong>drafts</strong> — nothing goes out until you approve it.
        </p>
        {planner.windows.length > 0 && (
          <p className="text-xs text-purple-800 mt-2">
            Campaign work is kept as it is (purple in the preview). The plan fills the empty spots around it and leaves a campaign&apos;s own product alone during its dates:{" "}
            {planner.windows.map((w) => `${PRODUCT_LABEL[w.product]}${w.endsAt ? ` until ${w.endsAt.slice(5, 10)}` : ""}`).join(", ")}.
          </p>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className={card}>
          <h3 className="font-semibold text-[#1A3A5C] mb-2">Products</h3>
          {PLANNER_PRODUCTS.map((p) => {
            const win = planner.windows.find((w) => w.product === p);
            return (
              <label key={p} className="flex items-center gap-2 text-sm py-1">
                <input type="checkbox" disabled={busy} checked={products.includes(p)} onChange={() => setProducts(toggle(products, p))} />
                {PRODUCT_LABEL[p]}
                {win && <span className="text-[11px] text-purple-700">campaign{win.endsAt ? ` until ${win.endsAt.slice(5, 10)}` : ""}</span>}
              </label>
            );
          })}
          {planner.windows.length > 0 && (
            <label className="flex items-start gap-2 text-xs text-slate-600 mt-2">
              <input type="checkbox" className="mt-0.5" disabled={busy} checked={includeCampaign} onChange={(e) => setIncludeCampaign(e.target.checked)} />
              Also write about a campaign&apos;s product during its dates (may double up with the campaign)
            </label>
          )}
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
        <p className="text-xs text-slate-500 mb-2">
          {planner.videos.length} offered{planner.hiddenVideos.length > 0 && <>, {planner.hiddenVideos.length} approved but not offered (below)</>}. Newest first, fresh ones ahead of ones already used in a post.
        </p>
        {planner.videos.length === 0 ? (
          <p className="text-sm text-slate-500">No approved videos to offer yet. Open the Video tab, and press <strong>Approve this video</strong> on the ones you want. Video slots stay empty until you do.</p>
        ) : (
          <>
            <p className="text-xs text-slate-500 mb-2">Tick the videos for this month. They are placed in the order shown, one per video slot. A 2-part series fills two days: Part 1, then Part 2 the next day.</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {planner.videos.map((v) => {
                const rest = restsUntil(v.lastUsedAt);
                const resting = !!rest && rest > new Date().toISOString().slice(0, 10);
                return (
                  <label key={v.id} className="flex items-start gap-2 border border-slate-200 rounded-lg px-3 py-2 text-sm">
                    <input type="checkbox" className="mt-1" disabled={busy} checked={videoIds.includes(v.id)} onChange={() => setVideoIds(toggle(videoIds, v.id))} />
                    <span>
                      <span className="font-medium text-slate-700">{PRODUCT_LABEL[v.product ?? "revalor"]}{v.series && <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700">2-part series</span>}</span>
                      <span className="block text-[11px] text-slate-400 font-mono break-all">{v.rawName}</span>
                      {v.lastUsedAt ? (
                        <span className={`block text-[11px] ${resting ? "text-amber-700" : "text-slate-500"}`}>
                          In {v.uses} {v.uses === 1 ? "post" : "posts"}, last {v.lastUsedAt.slice(0, 10)} · {resting ? `rests until ${rest}` : "free to reuse"}
                        </span>
                      ) : (
                        <span className="block text-[11px] text-green-700">Not used yet</span>
                      )}
                      {v.notes && <span className="block text-[11px] text-slate-500">{v.notes.slice(0, 80)}</span>}
                    </span>
                  </label>
                );
              })}
            </div>
            <label className="flex items-start gap-2 text-sm mt-3">
              <input type="checkbox" className="mt-1" disabled={busy} checked={fillOthers} onChange={(e) => setFillOthers(e.target.checked)} />
              <span>If video slots are left over, fill them with other approved videos — newest first, and one used in the last 30 days rests until its month is up</span>
            </label>
            <label className="flex items-center gap-2 text-sm mt-1">
              <input type="checkbox" disabled={busy} checked={reuse} onChange={(e) => setReuse(e.target.checked)} />
              Reuse the videos I ticked again if I still run out
            </label>
          </>
        )}
        {planner.hiddenVideos.length > 0 && (
          <details className="mt-3 text-xs text-slate-600">
            <summary className="cursor-pointer font-medium text-amber-700">{planner.hiddenVideos.length} approved {planner.hiddenVideos.length === 1 ? "video isn't" : "videos aren't"} offered here — why?</summary>
            <ul className="list-disc pl-5 mt-1 space-y-0.5">
              {planner.hiddenVideos.map((h) => <li key={h.name}><span className="font-mono">{h.name}</span> — {h.reason}</li>)}
            </ul>
          </details>
        )}
      </div>

      <div className={card}>
        <h3 className="font-semibold text-[#1A3A5C] mb-2">Preview of the month</h3>
        <p className="text-xs text-slate-500 mb-3">This is what the month will look like. It updates as you change the settings above, and costs nothing until you press the button below. Drag a written post to another day to move it.</p>
        <MonthGrid month={month} items={gridItems} windows={planner.windows} onMove={moveDraft} />
      </div>

      <div className={card}>
        <h3 className="font-semibold text-[#1A3A5C] mb-2">The month, week by week</h3>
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
                const weekVideos = slots.filter((x) => x.week === w.index && x.kind === "video" && !x.alsoOn);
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
          {busy ? "Working…" : "Write these as drafts"}
        </button>
        {progress && <span className="text-sm text-slate-500">{progress}</span>}
        {slots.length === 0 && !problem && <span className="text-sm text-slate-500">Nothing left to plan in this month.</span>}
      </div>


      {planId && monthDrafts.length > 0 && (
        <div className={card}>
          <h3 className="font-semibold text-[#1A3A5C] mb-1">Approve the month</h3>
          <p className="text-sm text-slate-600">
            {draftCount} written {draftCount === 1 ? "draft is" : "drafts are"} waiting for you
            {liveCount > 0 && <>, {liveCount} approved and waiting to post</>}
            {postedCount > 0 && <>, {postedCount} already posted</>}.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Approving sends each post out at its time. Anything rated high risk, with banned words, or missing an approved video stays a draft with the reason shown. Instagram pictures are made automatically after you approve.
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-3">
            {confirm === "approve" ? (
              <>
                <span className="text-sm font-medium text-slate-700">Release {draftCount} posts to publish at their times?</span>
                <button onClick={() => runPlanAction("approve")} disabled={busy} className="px-4 py-2 rounded-lg bg-green-600 text-white text-sm font-semibold hover:bg-green-700 disabled:opacity-50">{busy ? "Approving…" : "Yes, approve them"}</button>
                <button onClick={() => setConfirm(null)} disabled={busy} className="text-sm text-slate-500 underline">Cancel</button>
              </>
            ) : confirm === "pull" ? (
              <>
                <span className="text-sm font-medium text-slate-700">Put {liveCount} unposted posts back to draft?</span>
                <button onClick={() => runPlanAction("pull")} disabled={busy} className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-50">{busy ? "Working…" : "Yes, pull them back"}</button>
                <button onClick={() => setConfirm(null)} disabled={busy} className="text-sm text-slate-500 underline">Cancel</button>
              </>
            ) : (
              <>
                {draftCount > 0 && <button onClick={() => { setReleased(null); setPulledBack(null); setConfirm("approve"); }} disabled={busy} className="px-5 py-2.5 rounded-lg bg-green-600 text-white text-sm font-semibold hover:bg-green-700 disabled:opacity-50">Approve all {draftCount} drafts</button>}
                {liveCount > 0 && <button onClick={() => { setReleased(null); setPulledBack(null); setConfirm("pull"); }} disabled={busy} className="px-4 py-2 rounded-lg border border-red-300 text-red-700 text-sm font-medium hover:bg-red-50">Pull back unposted posts</button>}
              </>
            )}
          </div>
          {released && (
            <div className="mt-3 text-sm text-slate-700">
              <p className="font-semibold text-green-700">{released.scheduled} scheduled{released.waitingForImage > 0 && `, ${released.waitingForImage} waiting for their Instagram picture`}.</p>
              {released.held.length > 0 && (
                <div className="mt-1">
                  <p className="font-semibold text-amber-700">{released.held.length} held back as drafts:</p>
                  <ul className="list-disc pl-5 text-xs text-slate-600">
                    {released.held.map((h) => {
                      const d = drafts.find((x) => x.id === h.id);
                      return <li key={h.id}>{(d?.hook || d?.caption || "A post").slice(0, 60)} — {h.reason}</li>;
                    })}
                  </ul>
                </div>
              )}
              <a href="/admin/social?tab=plan" className="inline-block mt-2 font-semibold text-[#1A3A5C] underline">Reload the preview</a>
            </div>
          )}
          {pulledBack !== null && (
            <p className="mt-3 text-sm text-slate-700">{pulledBack} posts are back to drafts. <a href="/admin/social?tab=plan" className="font-semibold text-[#1A3A5C] underline">Reload the preview</a></p>
          )}
        </div>
      )}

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
          <a href="/admin/social?tab=plan" className="inline-block mt-3 mr-4 text-sm font-semibold text-[#1A3A5C] underline">Reload the preview with the written drafts</a>
          <a href="/admin/social?tab=calendar" className="inline-block mt-3 text-sm font-semibold text-[#1A3A5C] underline">Open the Calendar</a>
        </div>
      )}
    </div>
  );
}


interface QuickResult {
  video: { id: string; name: string };
  reason: "fresh" | "rested" | "reused" | "chosen";
  at: string;
  immediate: boolean;
  part2Scheduled: boolean;
  skipped: SocialPlatform[];
  results: { platform: SocialPlatform; status: "posted" | "scheduled" | "failed"; error?: string }[];
}

const REASON_TEXT: Record<QuickResult["reason"], string> = {
  fresh: "never used in a post",
  rested: "its 30-day rest is over",
  reused: "every video for this product was used recently, so this is the one used longest ago",
  chosen: "picked by you",
};

/** Pick a product → an approved video is chosen for it and goes to every connected platform together; the posts land on the Calendar. */
function QuickPost({ planner, card }: { planner: PlannerInfo; card: string }) {
  const productsWithVideo = useMemo(() => {
    const have = new Set(planner.videos.map((v) => v.product ?? "revalor"));
    return ([...PLANNER_PRODUCTS, "revalor"] as string[]).filter((p) => have.has(p as SocialVideoProduct));
  }, [planner.videos]);
  const [product, setProduct] = useState(productsWithVideo[0] ?? "");
  const [chosenId, setChosenId] = useState("");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [at, setAt] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<QuickResult | null>(null);

  const forProduct = planner.videos.filter((v) => (v.product ?? "revalor") === product);
  const pick = useMemo(() => pickQuickVideo(planner.videos, product, chosenId || null), [planner.videos, product, chosenId]);
  const { send, skipped } = quickPostPlatforms(planner.connected);
  const laterProblem = when === "later" && !at ? "Pick a date and time." : "";
  const canSend = !!pick && send.length > 0 && !laterProblem && !busy;

  async function go() {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const res = await fetch("/api/social/plan/quick-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product, videoAssetId: chosenId || undefined, when: when === "now" ? "now" : new Date(at).toISOString() }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) setError(j.error ?? `Failed (${res.status})`);
      else setResult(j as QuickResult);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  if (productsWithVideo.length === 0) {
    return (
      <div className={card}>
        <h2 className="text-lg font-bold text-[#1A3A5C]">Quick post</h2>
        <p className="text-sm text-slate-500 mt-1">No approved videos yet. Open the Video tab and press <strong>Approve this video</strong>, then pick a product here to post it everywhere at once.</p>
      </div>
    );
  }

  return (
    <div className={card}>
      <h2 className="text-lg font-bold text-[#1A3A5C]">Quick post</h2>
      <p className="text-sm text-slate-500 mb-3">Pick a product. An approved video is chosen for you and posted to every connected platform together. The posts also show on the Calendar.</p>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="text-sm">
          <span className="block text-xs font-semibold text-slate-500 mb-1">Product</span>
          <select value={product} onChange={(e) => { setProduct(e.target.value); setChosenId(""); setConfirming(false); }} disabled={busy} className="w-full border border-slate-300 rounded-lg px-3 py-1.5">
            {productsWithVideo.map((p) => <option key={p} value={p}>{PRODUCT_LABEL[p] ?? p}</option>)}
          </select>
        </label>
        <label className="text-sm">
          <span className="block text-xs font-semibold text-slate-500 mb-1">Video</span>
          <select value={chosenId} onChange={(e) => { setChosenId(e.target.value); setConfirming(false); }} disabled={busy} className="w-full border border-slate-300 rounded-lg px-3 py-1.5">
            <option value="">Auto-pick{pick && !chosenId ? `: ${pick.video.rawName}` : ""}</option>
            {forProduct.map((v) => <option key={v.id} value={v.id}>{v.rawName}{v.lastUsedAt ? " (used)" : ""}</option>)}
          </select>
        </label>
        <div className="text-sm">
          <span className="block text-xs font-semibold text-slate-500 mb-1">When</span>
          <div className="flex items-center gap-2">
            <select value={when} onChange={(e) => { setWhen(e.target.value as "now" | "later"); setConfirming(false); }} disabled={busy} className="border border-slate-300 rounded-lg px-3 py-1.5">
              <option value="now">Now</option>
              <option value="later">Schedule</option>
            </select>
            {when === "later" && <input type="datetime-local" value={at} onChange={(e) => { setAt(e.target.value); setConfirming(false); }} disabled={busy} className="border border-slate-300 rounded-lg px-2 py-1" />}
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        {QUICK_PLATFORMS.map((p) => (
          <span key={p} className={`rounded-full px-2.5 py-1 font-semibold ${send.includes(p) ? "bg-[#1A3A5C] text-white" : "bg-slate-100 text-slate-400 line-through"}`}>{PLATFORM_LABEL[p]}</span>
        ))}
        {skipped.length > 0 && <span className="text-slate-500">{skipped.map((p) => PLATFORM_LABEL[p]).join(", ")} not connected, so skipped.</span>}
      </div>
      {pick && <p className="mt-2 text-xs text-slate-500">Will use <strong>{pick.video.rawName}</strong>: {REASON_TEXT[pick.reason]}.{pick.video.series ? " It's a 2-part series: Part 2 goes out the next day." : ""}</p>}
      {laterProblem && <p className="mt-1 text-xs text-amber-700">{laterProblem}</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!confirming ? (
          <button type="button" disabled={!canSend} onClick={() => setConfirming(true)} className="rounded-lg bg-[#1A3A5C] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {when === "now" ? `Post to ${send.length} platforms now` : `Schedule on ${send.length} platforms`}
          </button>
        ) : (
          <>
            <span className="text-sm font-medium text-slate-700">{when === "now" ? `Publish "${pick?.video.rawName}" to ${send.map((p) => PLATFORM_LABEL[p]).join(", ")} right now?` : `Schedule it on ${send.length} platforms for ${new Date(at).toLocaleString()}?`}</span>
            <button type="button" disabled={busy} onClick={go} className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Working…" : "Yes, go"}</button>
            <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
          </>
        )}
      </div>

      {error && <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      {result && (
        <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          <p className="font-medium text-[#1A3A5C]">{result.immediate ? "Sent" : "Scheduled"}: {result.video.name}{result.part2Scheduled ? " (Part 2 scheduled for the next day)" : ""}</p>
          <ul className="mt-1 space-y-0.5">
            {result.results.map((r) => (
              <li key={r.platform} className={r.status === "failed" ? "text-red-700" : "text-slate-700"}>
                {PLATFORM_LABEL[r.platform]}: {r.status === "posted" ? "posted" : r.status === "scheduled" ? `scheduled for ${new Date(result.at).toLocaleString()}` : `failed: ${r.error ?? "unknown error"}`}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-slate-500">They&apos;re on the <a href="/admin/social?tab=calendar" className="underline">Calendar</a> and in Content.{result.results.some((r) => r.status === "failed") ? " A failed one can be retried from Content with Post now." : ""}</p>
        </div>
      )}
    </div>
  );
}
