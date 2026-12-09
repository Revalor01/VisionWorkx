"use client";

import { useMemo, useState } from "react";
import DraftCleanup from "./DraftCleanup";
import { useRouter } from "next/navigation";
import type { SocialBrand, SocialContent, SocialContentStatus, SocialPlatform, SocialVideoAsset } from "@/lib/database.types";
import MediaSpendCard from "./MediaSpendCard";
import ImportPostsModal from "./ImportPostsModal";

const STATUS_STYLE: Record<SocialContentStatus, string> = {
  draft: "bg-slate-100 text-slate-600",
  approved: "bg-sky-100 text-sky-700",
  scheduled: "bg-amber-100 text-amber-700",
  posted: "bg-green-100 text-green-700",
  failed: "bg-red-100 text-red-700",
};

const STATUS_DOT: Record<SocialContentStatus, string> = {
  draft: "bg-zinc-500",
  approved: "bg-sky-400",
  scheduled: "bg-amber-400",
  posted: "bg-green-400",
  failed: "bg-red-400",
};

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// new Date("YYYY-MM-DD") parses as UTC midnight, which can render as the
// previous day in timezones behind UTC — build the Date from local parts.
// A stored time as a datetime-local value ("YYYY-MM-DDTHH:mm", local time), so an
// imported draft's planned time is pre-filled next to Schedule.
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${dayKey(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function parseDayKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export default function ContentTab({
  brands,
  content,
  setContent,
  videoAssets,
  setVideoAssets,
  isAdmin = false,
}: {
  isAdmin?: boolean;
  brands: SocialBrand[];
  content: SocialContent[];
  setContent: React.Dispatch<React.SetStateAction<SocialContent[]>>;
  videoAssets: SocialVideoAsset[];
  setVideoAssets: React.Dispatch<React.SetStateAction<SocialVideoAsset[]>>;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [brandId, setBrandId] = useState(brands[0]?.id ?? "");
  const [platforms, setPlatforms] = useState<SocialPlatform[]>(["facebook", "instagram"]);
  const [postCount, setPostCount] = useState(7);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | SocialContentStatus>("all");
  const [competitorOnly, setCompetitorOnly] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [importMsg, setImportMsg] = useState("");
  const router = useRouter();
  const [scheduleDrafts, setScheduleDrafts] = useState<Record<string, string>>({});
  const [view, setView] = useState<"list" | "calendar">("list");
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  // "Generate next N days" batch
  const [batchDays, setBatchDays] = useState(10);
  const [batchPerDay, setBatchPerDay] = useState(1);
  const [batchVideos, setBatchVideos] = useState(1);
  const [batchPreview, setBatchPreview] = useState<{ estimate: { totalUsd: number; videoUsd: number; videos: number }; remaining: number; cap: number; monthToDate: number | null } | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchMsg, setBatchMsg] = useState("");

  async function refreshContent() {
    const res = await fetch("/api/social/content");
    const body = await res.json();
    if (res.ok) setContent(body.content ?? []);
  }

  async function runBatch(preview: boolean) {
    if (!brandId) {
      setBatchMsg("Pick a brand first.");
      return;
    }
    setBatchBusy(true);
    setBatchMsg("");
    try {
      const res = await fetch("/api/social/content/batch-generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brandId, days: batchDays, perDay: batchPerDay, videoCount: batchVideos, preview }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      if (preview) {
        setBatchPreview(body);
      } else {
        const r = body.result;
        setBatchPreview(null);
        setBatchMsg(
          r.skipped
            ? `Nothing generated (${r.skipped}).`
            : `Queued ${r.posts} posts for ${r.brandName}: ${r.scheduled} scheduled, ${r.draft} draft, ${r.heroVideosQueued} hero video(s) and ${r.imagesQueued} image(s) rendering in the background.`,
        );
        await refreshContent();
      }
    } catch (err) {
      setBatchMsg((err as Error).message);
    } finally {
      setBatchBusy(false);
    }
  }

  function togglePlatform(p: SocialPlatform) {
    setPlatforms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  }

  async function handleGenerate() {
    if (!brandId || platforms.length === 0) {
      setError("Pick a brand and at least one platform");
      return;
    }
    setGenerating(true);
    setError("");
    try {
      const res = await fetch("/api/social/content/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brandId, platforms, postCount }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setContent((prev) => [...body.content, ...prev]);
      setModalOpen(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGenerating(false);
    }
  }

  async function publishNow(id: string): Promise<SocialContent> {
    const res = await fetch(`/api/social/content/${id}/publish-now`, { method: "POST" });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
    setContent((prev) => prev.map((c) => (c.id === id ? body.content : c)));
    return body.content;
  }

  const VIDEO_POLL_INTERVAL_MS = 4000;
  const VIDEO_POLL_MAX_ATTEMPTS = 90; // ~6 min ceiling, above the route's own 5 min budget

  async function pollVideoAsset(assetId: string): Promise<SocialVideoAsset> {
    for (let attempt = 0; attempt < VIDEO_POLL_MAX_ATTEMPTS; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, VIDEO_POLL_INTERVAL_MS));
      const res = await fetch(`/api/social/video-assets/${assetId}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      const asset: SocialVideoAsset = body.asset;
      setVideoAssets((prev) => prev.map((v) => (v.id === asset.id ? asset : v)));
      if (asset.status === "ready") return asset;
      if (asset.status === "failed") throw new Error(asset.notes || "Video generation failed");
    }
    throw new Error("Still generating after several minutes — check back shortly, it should finish on its own");
  }

  async function generateVideoForPost(id: string, brandId?: string): Promise<SocialVideoAsset> {
    const res = await fetch(`/api/social/content/${id}/generate-video`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brandId }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
    setVideoAssets((prev) => [body.asset, ...prev]);
    setContent((prev) => prev.map((c) => (c.id === id ? { ...c, video_asset_id: body.asset.id } : c)));
    return pollVideoAsset(body.asset.id);
  }

  async function linkVideoAsset(id: string, videoAssetId: string) {
    await fetch(`/api/social/content/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoAssetId: videoAssetId || null }),
    });
    setContent((prev) => prev.map((c) => (c.id === id ? { ...c, video_asset_id: videoAssetId || null } : c)));
  }

  async function updateStatus(id: string, status: SocialContentStatus, scheduledAt?: string) {
    const res = await fetch(`/api/social/content/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, ...(scheduledAt ? { scheduledAt } : {}) }),
    });
    // Only show the new status once the server has saved it — otherwise a
    // failed Schedule looked done while the post stayed a draft.
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error ?? `HTTP ${res.status}`);
    }
    setContent((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status, scheduled_at: scheduledAt ?? c.scheduled_at } : c))
    );
  }

  async function deleteContent(id: string) {
    await fetch(`/api/social/content/${id}`, { method: "DELETE" });
    setContent((prev) => prev.filter((c) => c.id !== id));
  }

  function brandName(id: string) {
    return brands.find((b) => b.id === id)?.name ?? "—";
  }

  const filtered = content.filter(
    (c) =>
      (statusFilter === "all" || c.status === statusFilter) &&
      (!competitorOnly || c.source === "competitor_watch")
  );

  async function importCompetitorWatch() {
    setImportBusy(true);
    setImportMsg("");
    try {
      const res = await fetch("/api/cron/social-competitor-intake", { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      const skipped = body.skipped?.length ? `, ${body.skipped.length} skipped` : "";
      const warnings = body.warnings?.length ? `, ${body.warnings.length} with warnings` : "";
      setImportMsg(`Imported ${body.imported} draft(s), ${body.flagged} flagged${skipped}${warnings}.`);
      if (body.imported > 0) {
        setCompetitorOnly(true); // show what was just imported
        setStatusFilter("all"); // fresh rows are status 'draft'; don't let a non-draft status filter hide them
        router.refresh(); // re-run the server fetch so the new drafts appear
      }
    } catch (err) {
      setImportMsg((err as Error).message);
    } finally {
      setImportBusy(false);
    }
  }

  // ── Calendar derived state ──────────────────────────────────────
  const postsByDay = useMemo(() => {
    const map = new Map<string, SocialContent[]>();
    for (const c of content) {
      if (!c.scheduled_at) continue;
      const key = dayKey(new Date(c.scheduled_at));
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(c);
    }
    return map;
  }, [content]);

  const unscheduled = useMemo(
    () => content.filter((c) => (c.status === "draft" || c.status === "approved") && !c.scheduled_at),
    [content]
  );

  const calendarCells = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const startOffset = firstOfMonth.getDay(); // 0 = Sunday
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (Date | null)[] = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [calendarMonth]);

  const todayKey = dayKey(new Date());
  const selectedDayPosts = selectedDay ? (postsByDay.get(selectedDay) ?? []) : [];

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-lg font-semibold text-[#1A3A5C]">Content Calendar</h2>
        <div className="flex items-center gap-3">
          <div className="flex bg-white border border-[#B8860B] rounded-lg p-0.5">
            <button
              onClick={() => setView("list")}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                view === "list" ? "bg-[#1A3A5C] text-white" : "text-slate-500"
              }`}
            >
              List
            </button>
            <button
              onClick={() => setView("calendar")}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                view === "calendar" ? "bg-[#1A3A5C] text-white" : "text-slate-500"
              }`}
            >
              Calendar
            </button>
          </div>
          <button
            onClick={() => setImportOpen(true)}
            disabled={brands.length === 0}
            className="px-4 py-2 rounded-lg border border-[#1A3A5C] text-[#1A3A5C] text-sm font-medium hover:bg-blue-50 transition-colors disabled:opacity-40"
          >
            Import posts
          </button>
          <button
            onClick={() => setModalOpen(true)}
            disabled={brands.length === 0}
            className="px-4 py-2 rounded-lg bg-[#1A3A5C] text-white text-sm font-medium hover:bg-[#15304a] transition-colors disabled:opacity-40"
          >
            Generate Content
          </button>
        </div>
      </div>

      <MediaSpendCard focus="image" />

      <div className="bg-white border-2 border-[#B8860B] rounded-xl p-4 mb-6">
        <h3 className="text-sm font-semibold text-[#1A3A5C] mb-2">Generate next N days (batch)</h3>
        <p className="text-xs text-slate-500 mb-3">
          Queues a future-dated content calendar for the selected brand. Captions generate now; images and hero videos
          render in the background (within the monthly budget cap). Per-brand rules apply — e.g. Revalor Kids is
          image-first and capped at ~1 video/week.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-medium text-slate-600">
            Brand
            <select value={brandId} onChange={(e) => setBrandId(e.target.value)} className="mt-1 block border border-slate-300 rounded-lg px-2 py-1.5 text-sm">
              {brands.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Days (7–15)
            <input type="number" min={7} max={15} value={batchDays} onChange={(e) => setBatchDays(Math.min(15, Math.max(7, Number(e.target.value) || 7)))} className="mt-1 block w-20 border border-slate-300 rounded-lg px-2 py-1.5 text-sm" />
          </label>
          <label className="text-xs font-medium text-slate-600">
            Posts/day (1–3)
            <input type="number" min={1} max={3} value={batchPerDay} onChange={(e) => setBatchPerDay(Math.min(3, Math.max(1, Number(e.target.value) || 1)))} className="mt-1 block w-20 border border-slate-300 rounded-lg px-2 py-1.5 text-sm" />
          </label>
          <label className="text-xs font-medium text-slate-600">
            Hero videos
            <input type="number" min={0} value={batchVideos} onChange={(e) => setBatchVideos(Math.max(0, Number(e.target.value) || 0))} className="mt-1 block w-20 border border-slate-300 rounded-lg px-2 py-1.5 text-sm" />
          </label>
          <button type="button" onClick={() => runBatch(true)} disabled={batchBusy || !brandId} className="px-3 py-2 rounded-lg border border-[#1A3A5C] text-[#1A3A5C] text-sm font-medium hover:bg-blue-50 disabled:opacity-40">
            {batchBusy ? "…" : "Preview cost"}
          </button>
          <button type="button" onClick={() => runBatch(false)} disabled={batchBusy || !brandId} className="px-3 py-2 rounded-lg bg-[#1A3A5C] text-white text-sm font-medium hover:bg-[#15304a] disabled:opacity-40">
            {batchBusy ? "Working…" : "Generate"}
          </button>
        </div>
        {batchPreview && (
          <p className="mt-3 text-xs text-slate-600">
            Est. cost <strong>${batchPreview.estimate.totalUsd.toFixed(2)}</strong> ({batchPreview.estimate.videos} video(s) at ${batchPreview.estimate.videoUsd.toFixed(2)}).{" "}
            {batchPreview.monthToDate === null ? "Monthly spend unavailable." : <>Spent this month ${batchPreview.monthToDate.toFixed(2)} of ${batchPreview.cap.toFixed(0)} — <strong>${batchPreview.remaining.toFixed(2)} left</strong>.</>}
          </p>
        )}
        {batchMsg && <p className="mt-3 text-xs text-slate-700">{batchMsg}</p>}
      </div>

      {view === "list" ? (
        <>
          <div className="flex gap-2 mb-4 items-center flex-wrap">
            {(["all", "draft", "approved", "scheduled", "posted", "failed"] as const).map((s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium capitalize transition-colors ${
                  statusFilter === s ? "bg-[#1A3A5C] text-white" : "bg-white border border-[#B8860B] text-slate-600"
                }`}
              >
                {s}
              </button>
            ))}
            <span className="w-px h-5 bg-slate-200 mx-1" aria-hidden />
            <button
              onClick={() => setCompetitorOnly((v) => !v)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                competitorOnly ? "bg-violet-600 text-white" : "bg-white border border-violet-400 text-violet-700"
              }`}
            >
              Competitor Watch
            </button>
            {isAdmin && <DraftCleanup brands={brands} setContent={setContent} />}
            <button
              onClick={importCompetitorWatch}
              disabled={importBusy}
              className="ml-auto px-3 py-1.5 rounded-full text-xs font-medium border border-violet-400 text-violet-700 hover:bg-violet-50 disabled:opacity-40"
            >
              {importBusy ? "Importing…" : "Import from Competitor Watch"}
            </button>
          </div>
          {importMsg && <p className="mb-4 text-xs text-slate-700">{importMsg}</p>}

          {filtered.length === 0 ? (
            <div className="bg-white border border-dashed border-[#B8860B] rounded-xl p-10 text-center text-slate-400 text-sm">
              No content{statusFilter !== "all" ? ` with status "${statusFilter}"` : ""} yet.
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((c) => (
                <ContentCard
                  key={c.id}
                  c={c}
                  brands={brands}
                  brandName={brandName}
                  videoAssets={videoAssets}
                  scheduleDrafts={scheduleDrafts}
                  setScheduleDrafts={setScheduleDrafts}
                  updateStatus={updateStatus}
                  linkVideoAsset={linkVideoAsset}
                  generateVideoForPost={generateVideoForPost}
                  publishNow={publishNow}
                  deleteContent={deleteContent}
                />
              ))}
            </div>
          )}
        </>
      ) : (
        <div>
          {unscheduled.length > 0 && (
            <div className="mb-4 p-3 bg-white border border-dashed border-[#B8860B] rounded-xl">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                Unscheduled ({unscheduled.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {unscheduled.map((c) => (
                  <span
                    key={c.id}
                    className="text-xs px-2 py-1 rounded-lg bg-slate-100 border border-slate-300 text-slate-600"
                    title={c.hook || c.caption}
                  >
                    {brandName(c.brand_id)} · {c.platform} · {(c.hook || c.caption).slice(0, 30)}
                    {(c.hook || c.caption).length > 30 ? "…" : ""}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between mb-3">
            <button
              onClick={() => setCalendarMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
              className="text-sm text-slate-500 hover:text-[#1A3A5C] px-2"
            >
              ← Prev
            </button>
            <p className="text-sm font-semibold text-[#1A3A5C]">
              {calendarMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
            </p>
            <button
              onClick={() => setCalendarMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
              className="text-sm text-slate-500 hover:text-[#1A3A5C] px-2"
            >
              Next →
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 mb-4">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="text-center text-[10px] font-semibold uppercase tracking-wide text-slate-400 py-1">
                {d}
              </div>
            ))}
            {calendarCells.map((date, i) => {
              if (!date) return <div key={i} className="min-h-[84px] rounded-lg" />;
              const key = dayKey(date);
              const posts = postsByDay.get(key) ?? [];
              const isToday = key === todayKey;
              const isSelected = key === selectedDay;
              return (
                <button
                  key={i}
                  onClick={() => setSelectedDay(key === selectedDay ? null : key)}
                  className={`min-h-[84px] rounded-lg border p-1.5 text-left align-top transition-colors ${
                    isSelected
                      ? "border-purple-500 bg-purple-50"
                      : isToday
                        ? "border-sky-500 bg-sky-50"
                        : "border-slate-200 bg-white hover:border-slate-400"
                  }`}
                >
                  <span className={`text-xs ${isToday ? "text-sky-600 font-semibold" : "text-slate-500"}`}>
                    {date.getDate()}
                  </span>
                  <div className="mt-1 space-y-0.5">
                    {posts.slice(0, 3).map((p) => (
                      <div key={p.id} className="flex items-center gap-1">
                        <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${STATUS_DOT[p.status]}`} />
                        <span className="text-[10px] text-slate-500 truncate">{brandName(p.brand_id)}</span>
                      </div>
                    ))}
                    {posts.length > 3 && <p className="text-[10px] text-slate-400">+{posts.length - 3} more</p>}
                  </div>
                </button>
              );
            })}
          </div>

          {selectedDay && (
            <div>
              <p className="text-sm font-semibold text-[#1A3A5C] mb-3">
                {parseDayKey(selectedDay).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
                {selectedDayPosts.length === 0 && <span className="text-slate-400 font-normal"> — nothing scheduled</span>}
              </p>
              <div className="space-y-3">
                {selectedDayPosts.map((c) => (
                  <ContentCard
                    key={c.id}
                    c={c}
                    brands={brands}
                    brandName={brandName}
                    videoAssets={videoAssets}
                    scheduleDrafts={scheduleDrafts}
                    setScheduleDrafts={setScheduleDrafts}
                    updateStatus={updateStatus}
                    linkVideoAsset={linkVideoAsset}
                    generateVideoForPost={generateVideoForPost}
                    publishNow={publishNow}
                    deleteContent={deleteContent}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {importOpen && (
        <ImportPostsModal
          onClose={() => setImportOpen(false)}
          onImported={(rows) => {
            setContent((prev) => [...rows, ...prev]);
            setImportOpen(false);
          }}
        />
      )}

      {modalOpen && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white border-2 border-[#B8860B] rounded-2xl p-6 w-full max-w-md">
            <h3 className="text-lg font-bold text-[#1A3A5C] mb-4">Generate content</h3>
            {error && <div className="mb-3 p-2 rounded-lg bg-red-100 border border-red-300 text-red-700 text-sm">{error}</div>}

            <label className="block text-xs font-medium text-slate-500 mb-1">Brand</label>
            <select value={brandId} onChange={(e) => setBrandId(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm mb-4">
              {brands.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>

            <label className="block text-xs font-medium text-slate-500 mb-1">Platforms</label>
            <div className="flex gap-2 mb-4">
              {(["facebook", "instagram", "tiktok", "youtube"] as SocialPlatform[]).map((p) => (
                <button
                  key={p}
                  onClick={() => togglePlatform(p)}
                  className={`px-3 py-1.5 rounded-lg text-sm capitalize border transition-colors ${
                    platforms.includes(p) ? "border-[#1A3A5C] bg-blue-100 text-[#1A3A5C]" : "border-slate-300 text-slate-600"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <label className="block text-xs font-medium text-slate-500 mb-1">Number of posts (max 14)</label>
            <input
              type="number"
              min={1}
              max={14}
              value={postCount}
              onChange={(e) => setPostCount(Number(e.target.value))}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm mb-5"
            />

            <div className="flex gap-3">
              <button onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-slate-600 text-sm">
                Cancel
              </button>
              <button
                onClick={handleGenerate}
                disabled={generating}
                className="flex-1 bg-[#1A3A5C] text-white text-sm font-medium py-2 rounded-lg disabled:opacity-60"
              >
                {generating ? "Generating…" : "Generate"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ContentCard({
  c,
  brands,
  brandName,
  videoAssets,
  scheduleDrafts,
  setScheduleDrafts,
  updateStatus,
  linkVideoAsset,
  generateVideoForPost,
  publishNow,
  deleteContent,
}: {
  c: SocialContent;
  brands: SocialBrand[];
  brandName: (id: string) => string;
  videoAssets: SocialVideoAsset[];
  scheduleDrafts: Record<string, string>;
  setScheduleDrafts: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  updateStatus: (id: string, status: SocialContentStatus, scheduledAt?: string) => Promise<void>;
  linkVideoAsset: (id: string, videoAssetId: string) => Promise<void>;
  generateVideoForPost: (id: string, brandId?: string) => Promise<SocialVideoAsset>;
  publishNow: (id: string) => Promise<SocialContent>;
  deleteContent: (id: string) => Promise<void>;
}) {
  const [generatingImage, setGeneratingImage] = useState(false);
  const [imageError, setImageError] = useState("");
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [hasImage, setHasImage] = useState(!!c.image_path);
  const [generatingVideo, setGeneratingVideo] = useState(false);
  const [videoError, setVideoError] = useState("");
  const [videoBrandId, setVideoBrandId] = useState(c.brand_id);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [videoPreviewLoading, setVideoPreviewLoading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState("");
  const [statusError, setStatusError] = useState("");

  async function handleStatus(status: SocialContentStatus, scheduledAt?: string) {
    setStatusError("");
    try {
      await updateStatus(c.id, status, scheduledAt);
    } catch (err) {
      setStatusError(`Couldn't ${status === "scheduled" ? "schedule" : "update"} this post: ${(err as Error).message}`);
    }
  }

  async function handlePublishNow() {
    setPosting(true);
    setPostError("");
    try {
      await publishNow(c.id);
    } catch (err) {
      setPostError((err as Error).message);
    } finally {
      setPosting(false);
    }
  }

  async function generateVideo() {
    setGeneratingVideo(true);
    setVideoError("");
    try {
      await generateVideoForPost(c.id, videoBrandId);
    } catch (err) {
      setVideoError((err as Error).message);
    } finally {
      setGeneratingVideo(false);
    }
  }

  async function toggleVideoPreview() {
    if (videoPreviewUrl) {
      setVideoPreviewUrl(null);
      return;
    }
    if (!c.video_asset_id) return;
    const selectedAsset = videoAssets.find((v) => v.id === c.video_asset_id);
    const which = selectedAsset?.final_path ? "final" : "raw";
    setVideoPreviewLoading(true);
    setVideoError("");
    try {
      const res = await fetch(`/api/social/video-assets/${c.video_asset_id}/preview-url?which=${which}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setVideoPreviewUrl(body.url);
    } catch (err) {
      setVideoError((err as Error).message);
    } finally {
      setVideoPreviewLoading(false);
    }
  }

  async function generateImage() {
    setGeneratingImage(true);
    setImageError("");
    try {
      const res = await fetch(`/api/social/content/${c.id}/generate-image`, { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setPreviewDataUrl(body.dataUrl);
      setHasImage(true);
    } catch (err) {
      setImageError((err as Error).message);
    } finally {
      setGeneratingImage(false);
    }
  }

  async function loadExistingImage() {
    if (previewDataUrl) {
      setPreviewDataUrl(null);
      return;
    }
    try {
      const res = await fetch(`/api/social/content/${c.id}/image-url`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setPreviewDataUrl(body.url);
    } catch (err) {
      setImageError((err as Error).message);
    }
  }

  return (
    // id: the home page's "Needs your attention" links straight to a post (#post-<id>); the ring marks it.
    <div id={`post-${c.id}`} className="bg-white border-2 border-[#B8860B] rounded-xl p-4 scroll-mt-24 target:ring-4 target:ring-[#B8860B]/40">
      <div className="flex justify-between items-start mb-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-500">{brandName(c.brand_id)}</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 capitalize">{c.platform}</span>
          <span className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full ${STATUS_STYLE[c.status]}`}>
            {c.status}
          </span>
          {c.source === "competitor_watch" && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-violet-100 text-violet-700">
              From Competitor Watch
            </span>
          )}
          {c.competitor_flag && (
            <span
              className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700"
              title="This draft names a tracked competitor — review before approving."
            >
              ⚠ mentions {c.competitor_flag}
            </span>
          )}
        </div>
        <button onClick={() => deleteContent(c.id)} className="text-xs text-red-600 hover:underline">
          Delete
        </button>
      </div>
      {c.hook && <p className="font-medium text-sm text-[#1A3A5C] mb-1">{c.hook}</p>}
      <p className="text-sm text-slate-700 whitespace-pre-wrap mb-2">{c.caption}</p>
      {c.hashtags.length > 0 && (
        <p className="text-xs text-slate-400 mb-3">{c.hashtags.map((h) => `#${h}`).join(" ")}</p>
      )}
      {c.status !== "failed" && !c.image_path && c.failure_reason?.startsWith("Automatic image failed") && (
        <p className="text-xs text-red-600 mb-2">{c.failure_reason}</p>
      )}
      {c.status === "failed" && c.failure_reason && (
        <p className="text-xs text-red-600 mb-2">Failed: {c.failure_reason}</p>
      )}

      {c.platform !== "tiktok" && c.platform !== "youtube" && (c.status === "draft" || c.status === "approved" || c.status === "scheduled") && (
        <div className="mb-3">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={generateImage}
              disabled={generatingImage}
              className="text-xs font-medium text-purple-600 hover:underline disabled:opacity-50"
            >
              {generatingImage ? "Generating…" : hasImage ? "Regenerate image" : "Generate image"}
            </button>
            {hasImage && (
              <button onClick={loadExistingImage} className="text-xs font-medium text-sky-600 hover:underline">
                {previewDataUrl ? "Hide preview" : "Show image"}
              </button>
            )}
          </div>
          {imageError && <p className="text-xs text-red-600 mt-1">{imageError}</p>}
          {previewDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewDataUrl} alt="Generated post image" className="mt-2 w-40 rounded-lg border border-slate-300" />
          )}
        </div>
      )}

      {(c.platform === "instagram" || c.platform === "tiktok" || c.platform === "youtube") && (c.status === "draft" || c.status === "approved") && (
        <div className="mb-2">
          <label className="text-xs text-slate-500 mr-2">
            Video asset{" "}
            {c.platform === "tiktok"
              ? "(required for TikTok)"
              : c.platform === "youtube"
                ? "(required for YouTube)"
                : hasImage
                  ? "(optional — a generated image is already linked)"
                  : "(or generate an image above)"}
            :
          </label>
          <select
            value={c.video_asset_id ?? ""}
            onChange={(e) => {
              setVideoPreviewUrl(null);
              linkVideoAsset(c.id, e.target.value);
            }}
            className="text-xs border border-slate-300 rounded-lg px-2 py-1"
          >
            <option value="">— none —</option>
            {videoAssets
              .filter((v) => v.status === "ready")
              .map((v) => (
                <option key={v.id} value={v.id}>{brandName(v.brand_id)} — {v.id.slice(0, 8)}</option>
              ))}
          </select>
          {c.video_asset_id && (
            <button
              onClick={toggleVideoPreview}
              disabled={videoPreviewLoading}
              className="ml-2 text-xs font-medium text-sky-600 hover:underline disabled:opacity-50"
            >
              {videoPreviewLoading ? "Loading…" : videoPreviewUrl ? "Hide preview" : "Preview video"}
            </button>
          )}
          <label className="text-xs text-slate-500 ml-2 mr-1">Generate as:</label>
          <select
            value={videoBrandId}
            onChange={(e) => setVideoBrandId(e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-2 py-1"
          >
            {brands.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <button
            onClick={generateVideo}
            disabled={generatingVideo}
            className="ml-2 text-xs font-medium text-purple-600 hover:underline disabled:opacity-50"
          >
            {generatingVideo ? "Generating… (usually 2-4 min)" : "Generate video"}
          </button>
          {videoError && <p className="text-xs text-red-600 mt-1">{videoError}</p>}
          {videoPreviewUrl && (
            <video controls src={videoPreviewUrl} className="mt-2 w-full max-w-sm rounded-lg bg-black" />
          )}
        </div>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        {c.status === "draft" && (
          <button onClick={() => handleStatus("approved")} className="text-xs font-medium text-sky-700 hover:underline">
            Approve
          </button>
        )}
        {(c.status === "approved" || c.status === "draft") && (
          <>
            <input
              type="datetime-local"
              value={scheduleDrafts[c.id] ?? toLocalInput(c.scheduled_at)}
              onChange={(e) => setScheduleDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
              className="text-xs border border-slate-300 rounded-lg px-2 py-1"
            />
            <button
              onClick={() => {
                const when = scheduleDrafts[c.id] ?? toLocalInput(c.scheduled_at);
                if (when) handleStatus("scheduled", new Date(when).toISOString());
              }}
              disabled={!(scheduleDrafts[c.id] ?? toLocalInput(c.scheduled_at))}
              className="text-xs font-medium text-amber-600 hover:underline disabled:opacity-40"
            >
              Schedule
            </button>
          </>
        )}
        {statusError && <p className="w-full text-xs text-red-600">{statusError}</p>}
        {c.auto_image && !c.image_path && (
          <span
            className="text-xs rounded-full bg-violet-100 text-violet-700 px-2 py-0.5"
            title="An image is made automatically before this post publishes"
          >
            Auto image
          </span>
        )}
        {c.status === "scheduled" && c.scheduled_at && (
          <span className="text-xs text-slate-500">Scheduled for {new Date(c.scheduled_at).toLocaleString()}</span>
        )}
        {(c.status === "draft" || c.status === "approved" || c.status === "scheduled" || c.status === "failed") && (
          <button
            onClick={handlePublishNow}
            disabled={posting}
            className="text-xs font-medium text-green-700 hover:underline disabled:opacity-50"
          >
            {posting ? "Posting…" : "Post now"}
          </button>
        )}
      </div>
      {postError && <p className="text-xs text-red-600 mt-1">{postError}</p>}
    </div>
  );
}
