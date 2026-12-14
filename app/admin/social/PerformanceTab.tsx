"use client";

import { useEffect, useState } from "react";
import { useOnChange } from "@/lib/hooks";
import type { SocialBrand } from "@/lib/database.types";
import PostingLog from "./PostingLog";
import { FacebookIcon, InstagramIcon, LinkedInIcon, TikTokIcon, YouTubeIcon } from "./PlatformIcons";

interface PostRow {
  contentId: string;
  brandId: string;
  platform: string;
  postedAt: string | null;
  hook: string | null;
  caption: string;
  reach: number | null;
  impressions: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  views: number | null;
  engagementRate: number | null;
  rateOnViews: boolean;
  trackedClicks: number | null;
  linkClicks: number | null;
}

const engOf = (p: { likes: number | null; comments: number | null; shares: number | null }) =>
  (p.likes ?? 0) + (p.comments ?? 0) + (p.shares ?? 0);

interface PerfData {
  days: number;
  summary: {
    postCount: number;
    postsWithMetrics: number;
    totalReach: number;
    totalImpressions: number;
    totalViews: number;
    totalEngagements: number;
    totalTrackedClicks: number;
    totalNativeLinkClicks: number;
    avgEngagementRate: number | null;
    nativeMetricsAvailable: boolean;
  };
  byBrand: { brandId: string; name: string; postCount: number; totalTrackedClicks: number }[];
  byProduct: { product: string; postCount: number; totalTrackedClicks: number; clicksPerPost: number }[];
  followers: { brandId: string; brand: string; pageName: string | null; followers: number; change: number | null; history: { date: string; followers: number }[] }[];
  followerThreshold: number;
  byPlatform: {
    platform: string;
    postCount: number;
    totalReach: number;
    totalViews: number;
    postsWithViews: number;
    totalEngagements: number;
    totalTrackedClicks: number;
    avgEngagementRate: number | null;
  }[];
  byHour: { hour: number; postCount: number; avgEngagementRate: number | null }[];
  linkedin: {
    postCount: number;
    accounts: { account: string; label: string; clicks: number }[];
    byProduct: { product: string; postCount: number; clicks: number }[];
  } | null;
  topHooks: string[];
  posts: PostRow[];
}

const fmt = (n: number | null | undefined) =>
  n == null ? "—" : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
const pct = (x: number | null | undefined) =>
  x == null ? "—" : `${(x * 100).toFixed(1)}%`;

// TikTok and YouTube post through SocialAPI.ai: it gives views, likes and comments (plus shares on TikTok) but no reach, so Reach shows a dash for them and their rate is engagements ÷ views.
const NO_REACH = ["tiktok", "youtube"];
const isVideoPlatform = (p: string) => NO_REACH.includes(p);

function platformIcon(p: string) {
  if (p === "facebook") return <FacebookIcon />;
  if (p === "instagram") return <InstagramIcon uid={`perf-${p}`} />;
  if (p === "tiktok") return <TikTokIcon />;
  if (p === "youtube") return <YouTubeIcon />;
  if (p.startsWith("LinkedIn")) return <LinkedInIcon />;
  return null;
}

export default function PerformanceTab({ brands }: { brands: SocialBrand[] }) {
  const [brandId, setBrandId] = useState<string>("");
  const [days, setDays] = useState<number>(30);
  // Result of the latest fetch, tagged with the filters it was for. While a
  // new fetch is in flight the previous data stays on screen.
  const queryKey = `${brandId}:${days}`;
  const [result, setResult] = useState<{ key: string; data: PerfData | null; error: string | null } | null>(null);
  const loading = result?.key !== queryKey;
  const data = result?.data ?? null;
  const error = loading ? null : result.error;
  const [page, setPage] = useState(0);

  const PAGE_SIZE = 10;

  const brandName = (id: string) => brands.find((b) => b.id === id)?.name ?? "—";

  useOnChange(queryKey, () => setPage(0));

  useEffect(() => {
    let cancelled = false;
    const key = `${brandId}:${days}`;
    const qs = new URLSearchParams({ days: String(days) });
    if (brandId) qs.set("brandId", brandId);
    fetch(`/api/social/performance?${qs}`)
      .then(async (res) => {
        if (!res.ok) throw new Error((await res.json()).error ?? `HTTP ${res.status}`);
        return (await res.json()) as PerfData;
      })
      .then(
        (fresh) => {
          if (!cancelled) setResult({ key, data: fresh, error: null });
        },
        (e: Error) => {
          if (!cancelled) setResult((prev) => ({ key, data: prev?.data ?? null, error: e.message }));
        }
      );
    return () => {
      cancelled = true;
    };
  }, [brandId, days]);

  const maxHourEng = Math.max(
    0.0001,
    ...(data?.byHour.map((h) => h.avgEngagementRate ?? 0) ?? [])
  );

  return (
    <div className="space-y-6">
      {/* controls */}
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={brandId}
          onChange={(e) => setBrandId(e.target.value)}
          className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
        >
          <option value="">All brands</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <div className="flex gap-1 bg-white border border-[#B8860B] rounded-lg p-1">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                days === d ? "bg-[#1A3A5C] text-white" : "text-slate-500 hover:bg-slate-100"
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
        {loading && <span className="text-sm text-slate-400">Loading…</span>}
      </div>

      <PostingLog brands={brands} brandId={brandId} days={days} />

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      {data && (() => { const native = data.summary.nativeMetricsAvailable; return (
        <>
          {/* summary cards */}
          <div className={`grid grid-cols-2 sm:grid-cols-3 gap-3 ${native ? "lg:grid-cols-7" : "lg:grid-cols-4"}`}>
            {(native
              ? [
                  { label: "Posts", value: String(data.summary.postCount) },
                  { label: "With platform stats", value: `${data.summary.postsWithMetrics}/${data.summary.postCount}` },
                  { label: "Total reach", value: fmt(data.summary.totalReach) },
                  { label: "Video views", value: fmt(data.summary.totalViews) },
                  { label: "Engagements", value: fmt(data.summary.totalEngagements) },
                  { label: "Avg eng. rate", value: pct(data.summary.avgEngagementRate) },
                  { label: "Link clicks (tracked)", value: fmt(data.summary.totalTrackedClicks) },
                ]
              : [
                  { label: "Posts", value: String(data.summary.postCount) },
                  { label: "Link clicks (tracked)", value: fmt(data.summary.totalTrackedClicks) },
                  { label: "Clicks per post", value: data.summary.postCount ? (data.summary.totalTrackedClicks / data.summary.postCount).toFixed(1) : "—" },
                  { label: "Facebook followers", value: fmt(data.followers.reduce((a, f) => a + f.followers, 0)) },
                ]
            ).map((c) => (
              <div
                key={c.label}
                className="bg-white border border-[#B8860B] rounded-xl px-4 py-3"
              >
                <div className="text-xs text-slate-400 font-medium">{c.label}</div>
                <div className="text-xl font-bold text-[#1A3A5C] mt-0.5">{c.value}</div>
              </div>
            ))}
          </div>

          {!native && (
            <div className="bg-sky-50 border border-sky-200 text-sky-900 text-sm rounded-lg px-4 py-3">
              <strong>Reach and engagement aren&apos;t available yet.</strong> Facebook shares post stats only once a Page
              has about {data.followerThreshold} followers; every Revalor Page is below that, so these come back empty
              (not zero). Until then, tracked link clicks and follower growth below are the real signals.
            </div>
          )}

          {/* followers + clicks by product / brand */}
          <div className="grid lg:grid-cols-3 gap-4">
            <div className="bg-white border border-[#B8860B] rounded-xl p-4">
              <h3 className="text-sm font-semibold text-[#1A3A5C] mb-1">Facebook followers</h3>
              <p className="text-xs text-slate-400 mb-3">Full stats switch on at ~{data.followerThreshold} · change over this window</p>
              <ul className="space-y-2.5">
                {data.followers.map((f) => (
                  <li key={f.brandId}>
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="text-slate-700 truncate" title={f.pageName ?? undefined}>{f.brand}</span>
                      <span className="tabular-nums font-semibold text-[#1A3A5C]">
                        {f.followers}
                        {f.change != null && f.change !== 0 && (
                          <span className={`ml-1.5 text-xs ${f.change > 0 ? "text-green-700" : "text-red-600"}`}>{f.change > 0 ? `+${f.change}` : f.change}</span>
                        )}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 bg-slate-100 rounded overflow-hidden" title={`${f.followers} of ~${data.followerThreshold}`}>
                      <div className="h-full bg-[#B8860B]" style={{ width: `${Math.min(100, (f.followers / data.followerThreshold) * 100)}%` }} />
                    </div>
                  </li>
                ))}
                {data.followers.length === 0 && <li className="text-sm text-slate-400">No connected Facebook Pages.</li>}
              </ul>
              {data.followers.every((f) => f.history.length < 2) && data.followers.length > 0 && (
                <p className="text-xs text-slate-400 mt-3">Growth shows once a few daily snapshots are saved (every 6h).</p>
              )}
            </div>

            <div className="bg-white border border-[#B8860B] rounded-xl p-4">
              <h3 className="text-sm font-semibold text-[#1A3A5C] mb-3">Clicks by product</h3>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-slate-400 text-left">
                    <th className="font-medium pb-1">Product</th>
                    <th className="font-medium pb-1 text-right">Posts</th>
                    <th className="font-medium pb-1 text-right">Clicks</th>
                    <th className="font-medium pb-1 text-right">Per post</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byProduct.map((p) => (
                    <tr key={p.product} className="border-t border-slate-100">
                      <td className="py-1.5 text-slate-700">{p.product}</td>
                      <td className="py-1.5 text-right tabular-nums">{p.postCount}</td>
                      <td className="py-1.5 text-right tabular-nums font-semibold">{fmt(p.totalTrackedClicks)}</td>
                      <td className="py-1.5 text-right tabular-nums text-slate-500">{p.clicksPerPost.toFixed(1)}</td>
                    </tr>
                  ))}
                  {data.byProduct.length === 0 && (
                    <tr><td colSpan={4} className="py-3 text-center text-slate-400">No posts.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="bg-white border border-[#B8860B] rounded-xl p-4">
              <h3 className="text-sm font-semibold text-[#1A3A5C] mb-3">Clicks by brand</h3>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-slate-400 text-left">
                    <th className="font-medium pb-1">Brand</th>
                    <th className="font-medium pb-1 text-right">Posts</th>
                    <th className="font-medium pb-1 text-right">Clicks</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byBrand.map((b) => (
                    <tr key={b.brandId} className="border-t border-slate-100">
                      <td className="py-1.5 text-slate-700">{b.name}</td>
                      <td className="py-1.5 text-right tabular-nums">{b.postCount}</td>
                      <td className="py-1.5 text-right tabular-nums font-semibold">{fmt(b.totalTrackedClicks)}</td>
                    </tr>
                  ))}
                  {data.byBrand.length === 0 && (
                    <tr><td colSpan={3} className="py-3 text-center text-slate-400">No posts.</td></tr>
                  )}
                </tbody>
              </table>
              <p className="text-xs text-slate-400 mt-2">Tracked <code>/go</code> link clicks; known robots (e.g. link previews) excluded.</p>
            </div>
          </div>

          {/* what's feeding the content engine */}
          {data.topHooks.length > 0 && (
            <div className="bg-white border border-[#B8860B] rounded-xl p-4">
              <h3 className="text-sm font-semibold text-[#1A3A5C] mb-2">
                What&apos;s feeding the content engine
              </h3>
              <p className="text-xs text-slate-400 mb-3">
                Top-performing hooks from this window — the generator uses these as
                &quot;make more like this&quot; examples.
              </p>
              <ul className="space-y-1.5">
                {data.topHooks.map((h, i) => (
                  <li key={i} className="text-sm text-slate-700 flex gap-2">
                    <span className="text-slate-300">{i + 1}.</span>
                    <span className="italic">&ldquo;{h}&rdquo;</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* LinkedIn via Zapier: Revalor LLC page (personal profile switched off 2026-12-12, PROFILE_POSTING_ENABLED) */}
          {data.linkedin && (
            <div className="bg-white border border-[#B8860B] rounded-xl p-4">
              <h3 className="text-sm font-semibold text-[#1A3A5C] mb-1 flex items-center gap-2">
                <LinkedInIcon /> LinkedIn
              </h3>
              <p className="text-xs text-slate-500 mb-3">
                Each scheduled post goes to both accounts. LinkedIn doesn&apos;t share likes or views with Zapier, so
                this is posts sent and clicks on each post&apos;s tracked product link.
              </p>
              <div className="grid sm:grid-cols-3 gap-3 mb-3">
                <div className="border border-[#B8860B] rounded-lg p-3">
                  <div className="text-xs text-slate-400">Posts sent</div>
                  <div className="text-lg font-semibold text-[#1A3A5C]">{data.linkedin.postCount}</div>
                </div>
                {data.linkedin.accounts.map((a) => (
                  <div key={a.account} className="border border-[#B8860B] rounded-lg p-3">
                    <div className="text-xs text-slate-400">Clicks · {a.label}</div>
                    <div className="text-lg font-semibold text-[#1A3A5C]">{fmt(a.clicks)}</div>
                  </div>
                ))}
              </div>
              {data.linkedin.byProduct.length > 0 ? (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-slate-400 text-left">
                      <th className="font-medium pb-1">Product</th>
                      <th className="font-medium pb-1 text-right">Posts</th>
                      <th className="font-medium pb-1 text-right">Clicks (both accounts)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.linkedin.byProduct.map((p) => (
                      <tr key={p.product} className="border-t border-slate-100">
                        <td className="py-1.5">{p.product}</td>
                        <td className="py-1.5 text-right">{p.postCount}</td>
                        <td className="py-1.5 text-right">{fmt(p.clicks)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-sm text-slate-400">No LinkedIn posts went out in this period.</p>
              )}
            </div>
          )}

          <div className="grid lg:grid-cols-2 gap-4">
            {/* by platform */}
            <div className="bg-white border border-[#B8860B] rounded-xl p-4">
              <h3 className="text-sm font-semibold text-[#1A3A5C] mb-3">By platform</h3>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-slate-400 text-left">
                    <th className="font-medium pb-1">Platform</th>
                    <th className="font-medium pb-1 text-right">Posts</th>
                    {native && <th className="font-medium pb-1 text-right">Reach</th>}
                    {native && <th className="font-medium pb-1 text-right">Views</th>}
                    {native && <th className="font-medium pb-1 text-right">Eng.</th>}
                    {native && <th className="font-medium pb-1 text-right">Rate</th>}
                    <th className="font-medium pb-1 text-right">Clicks</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byPlatform.map((p) => (
                    <tr key={p.platform} className="border-t border-slate-100">
                      <td className="py-1.5 flex items-center gap-2 capitalize">
                        {platformIcon(p.platform)}
                        {p.platform}
                      </td>
                      <td className="py-1.5 text-right">{p.postCount}</td>
                      {native && <td className="py-1.5 text-right">{isVideoPlatform(p.platform) ? "—" : fmt(p.totalReach)}</td>}
                      {native && <td className="py-1.5 text-right">{isVideoPlatform(p.platform) ? (p.postsWithViews ? fmt(p.totalViews) : "—") : "—"}</td>}
                      {native && <td className="py-1.5 text-right">{isVideoPlatform(p.platform) && !p.postsWithViews ? "—" : fmt(p.totalEngagements)}</td>}
                      {native && <td className="py-1.5 text-right" title={isVideoPlatform(p.platform) ? "Engagements ÷ views" : "Engagements ÷ reach"}>{pct(p.avgEngagementRate)}</td>}
                      <td className="py-1.5 text-right">{fmt(p.totalTrackedClicks)}</td>
                    </tr>
                  ))}
                  {data.byPlatform.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-3 text-center text-slate-400">
                        No posts.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <p className="mt-2 text-[11px] text-slate-400">TikTok and YouTube report views, likes and comments (shares on TikTok only), no reach, so their rate is engagements ÷ views, not ÷ reach like Instagram. TikTok counts arrive 24–48h late and cover only the account&apos;s 20 most recent posts, so new posts show a dash at first. Instagram and TikTok captions can&apos;t hold a clickable link, so their clicks stay at 0.</p>
            </div>

            {/* best posting hours — needs engagement rates, so only once Facebook shares stats */}
            {native && <div className="bg-white border border-[#B8860B] rounded-xl p-4">
              <h3 className="text-sm font-semibold text-[#1A3A5C] mb-1">
                Engagement by hour posted
              </h3>
              <p className="text-xs text-slate-400 mb-3">UTC · bar = avg engagement rate</p>
              <div className="space-y-1">
                {data.byHour
                  .slice()
                  .sort((a, b) => a.hour - b.hour)
                  .map((h) => (
                    <div key={h.hour} className="flex items-center gap-2 text-xs">
                      <span className="w-10 text-right text-slate-400 tabular-nums">
                        {String(h.hour).padStart(2, "0")}:00
                      </span>
                      <div className="flex-1 bg-slate-100 rounded h-3 overflow-hidden">
                        <div
                          className="h-full bg-[#2E6DA4]"
                          style={{
                            width: `${((h.avgEngagementRate ?? 0) / maxHourEng) * 100}%`,
                          }}
                        />
                      </div>
                      <span className="w-12 text-right text-slate-500 tabular-nums">
                        {pct(h.avgEngagementRate)}
                      </span>
                      <span className="w-8 text-right text-slate-300 tabular-nums">
                        {h.postCount}p
                      </span>
                    </div>
                  ))}
                {data.byHour.length === 0 && (
                  <p className="text-slate-400 text-sm py-2">No posted content yet.</p>
                )}
              </div>
            </div>}
          </div>

          {/* ranked posts */}
          <div className="bg-white border border-[#B8860B] rounded-xl p-4 overflow-x-auto">
            <h3 className="text-sm font-semibold text-[#1A3A5C] mb-3">
              Top posts {brandId ? "" : "(all brands)"}
            </h3>
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr className="text-xs text-slate-400 text-left">
                  <th className="font-medium pb-2 w-6">#</th>
                  {!brandId && <th className="font-medium pb-2">Brand</th>}
                  <th className="font-medium pb-2">Platform</th>
                  <th className="font-medium pb-2">Posted</th>
                  <th className="font-medium pb-2">Hook / caption</th>
                  {native && <th className="font-medium pb-2 text-right">Reach</th>}
                  {native && <th className="font-medium pb-2 text-right">Views</th>}
                  {native && <th className="font-medium pb-2 text-right">Eng.</th>}
                  {native && <th className="font-medium pb-2 text-right">Rate</th>}
                  <th className="font-medium pb-2 text-right">Clicks</th>
                </tr>
              </thead>
              <tbody>
                {data.posts
                  .slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE)
                  .map((p, i) => (
                  <tr key={p.contentId} className="border-t border-slate-100 align-top">
                    <td className="py-2 text-slate-300 tabular-nums">
                      {page * PAGE_SIZE + i + 1}
                    </td>
                    {!brandId && (
                      <td className="py-2 text-slate-600">{brandName(p.brandId)}</td>
                    )}
                    <td className="py-2">
                      <span className="inline-flex items-center gap-1.5 capitalize">
                        {platformIcon(p.platform)}
                        {p.platform}
                      </span>
                    </td>
                    <td className="py-2 text-slate-500 whitespace-nowrap">
                      {p.postedAt
                        ? new Date(p.postedAt).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                          })
                        : "—"}
                    </td>
                    <td className="py-2 text-slate-700 max-w-[320px]">
                      <span className="line-clamp-2">
                        {p.hook?.trim() || p.caption.slice(0, 140)}
                      </span>
                    </td>
                    {native && <td className="py-2 text-right tabular-nums">{fmt(p.reach)}</td>}
                    {native && <td className="py-2 text-right tabular-nums">{fmt(p.views)}</td>}
                    {native && <td className="py-2 text-right tabular-nums">{p.likes == null && p.comments == null && p.shares == null ? "—" : fmt(engOf(p))}</td>}
                    {native && <td className="py-2 text-right tabular-nums" title={p.rateOnViews ? "Engagements ÷ views" : "Engagements ÷ reach"}>{pct(p.engagementRate)}</td>}
                    <td className="py-2 text-right tabular-nums">
                      {fmt(p.trackedClicks)}
                      {p.linkClicks != null && (
                        <span className="text-slate-300"> / {fmt(p.linkClicks)}</span>
                      )}
                    </td>
                  </tr>
                ))}
                {data.posts.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-6 text-center text-slate-400">
                      No posts in this window.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            {data.posts.length > PAGE_SIZE && (
              <div className="flex items-center justify-between mt-3">
                <span className="text-xs text-slate-400 tabular-nums">
                  {page * PAGE_SIZE + 1}&ndash;
                  {Math.min((page + 1) * PAGE_SIZE, data.posts.length)} of{" "}
                  {data.posts.length}
                </span>
                <div className="flex gap-1">
                  <button
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    disabled={page === 0}
                    className="px-3 py-1.5 rounded-md text-sm font-medium border border-slate-200 text-slate-600 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100"
                  >
                    ← Prev
                  </button>
                  <button
                    onClick={() =>
                      setPage((p) =>
                        (p + 1) * PAGE_SIZE < data.posts.length ? p + 1 : p
                      )
                    }
                    disabled={(page + 1) * PAGE_SIZE >= data.posts.length}
                    className="px-3 py-1.5 rounded-md text-sm font-medium border border-slate-200 text-slate-600 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100"
                  >
                    Next →
                  </button>
                </div>
              </div>
            )}

            {data.posts.some((p) => p.linkClicks != null) && (
              <p className="text-xs text-slate-400 mt-2">
                Clicks = our tracked <code>/go</code> clicks / native platform link
                clicks.
              </p>
            )}
          </div>
        </>
      ); })()}
    </div>
  );
}
