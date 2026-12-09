"use client";

import type { SocialPlatform } from "@/lib/database.types";
import type { CampaignWindow } from "@/lib/social/campaignPosts";

// A month laid out as a grid — used by the Plan tab's preview. Pure display: the caller decides what
// goes on each day. Days are UTC days, the same ones the planner schedules by.

export type GridKind = "campaign" | "planned" | "video" | "video-empty" | "draft" | "scheduled" | "posted";

export interface GridItem {
  id: string;
  /** ISO time. */
  at: string;
  kind: GridKind;
  platform?: SocialPlatform;
  title: string;
  /** Second line: product, campaign name, status. */
  sub?: string;
  product?: string | null;
  /** A written post that can be dragged to another day. */
  movable?: boolean;
}

const KIND_STYLE: Record<GridKind, string> = {
  campaign: "bg-purple-100 text-purple-900 border border-purple-300",
  planned: "bg-slate-50 text-slate-600 border border-dashed border-slate-400",
  video: "bg-green-100 text-green-900 border border-green-400",
  "video-empty": "bg-red-50 text-red-700 border border-dashed border-red-400",
  draft: "bg-amber-50 text-amber-900 border border-amber-300",
  scheduled: "bg-sky-100 text-sky-900 border border-sky-400",
  posted: "bg-slate-200 text-slate-600 border border-slate-300",
};
export const KIND_LABEL: Record<GridKind, string> = {
  campaign: "Campaign post",
  planned: "Planned (not written yet)",
  video: "Approved video",
  "video-empty": "Needs a video",
  draft: "Written draft",
  scheduled: "Approved, will post",
  posted: "Posted",
};
const SHORT: Record<SocialPlatform, string> = { facebook: "FB", instagram: "IG", tiktok: "TT", youtube: "YT" };
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const hourLabel = (iso: string) => {
  const h = new Date(iso).getUTCHours();
  return `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "a" : "p"}`;
};

export default function MonthGrid({ month, items, windows = [], onMove }: { month: string; items: GridItem[]; windows?: CampaignWindow[]; onMove?: (itemId: string, newAtISO: string) => void }) {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const total = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (Date | null)[] = Array.from({ length: first.getUTCDay() }, () => null);
  for (let d = 1; d <= total; d++) cells.push(new Date(Date.UTC(y, m - 1, d)));
  while (cells.length % 7 !== 0) cells.push(null);

  const byDay = new Map<string, GridItem[]>();
  for (const it of items) {
    const k = it.at.slice(0, 10);
    byDay.set(k, [...(byDay.get(k) ?? []), it].sort((a, b) => (a.at < b.at ? -1 : 1)));
  }
  const inCampaign = (d: Date) => windows.some((w) => (!w.startsAt || new Date(w.startsAt) <= new Date(d.getTime() + 86_399_000)) && (!w.endsAt || new Date(w.endsAt) > d));

  const count = (k: GridKind) => items.filter((i) => i.kind === k).length;

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-3 text-xs">
        {(Object.keys(KIND_LABEL) as GridKind[]).map((k) => (
          <span key={k} className={`px-2 py-1 rounded ${KIND_STYLE[k]}`}>{KIND_LABEL[k]}: <strong>{count(k)}</strong></span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden text-xs">
        {WEEKDAYS.map((w) => <div key={w} className="bg-slate-100 px-2 py-1 font-semibold text-slate-500">{w}</div>)}
        {cells.map((d, i) => {
          if (!d) return <div key={i} className="bg-slate-50 min-h-24" />;
          const list = byDay.get(dayKey(d)) ?? [];
          return (
            <div
              key={i}
              className={`bg-white min-h-24 p-1 ${inCampaign(d) ? "border-t-2 border-purple-300" : ""}`}
              onDragOver={onMove ? (e) => e.preventDefault() : undefined}
              onDrop={
                onMove
                  ? (e) => {
                      e.preventDefault();
                      const id = e.dataTransfer.getData("text/plain");
                      const item = items.find((x) => x.id === id);
                      // Same time of day, new day.
                      if (item?.movable && item.at.slice(0, 10) !== dayKey(d)) onMove(id, `${dayKey(d)}T${item.at.slice(11)}`);
                    }
                  : undefined
              }
            >
              <div className="text-[11px] text-slate-400 mb-0.5">{d.getUTCDate()}</div>
              <div className="space-y-1">
                {list.map((it) => (
                  <div
                    key={it.id}
                    draggable={!!onMove && !!it.movable}
                    onDragStart={(e) => e.dataTransfer.setData("text/plain", it.id)}
                    className={`rounded px-1 py-0.5 leading-tight ${KIND_STYLE[it.kind]} ${onMove && it.movable ? "cursor-grab" : ""}`}
                    title={`${it.title}${it.sub ? ` — ${it.sub}` : ""}`}>
                    <span className="font-semibold">{it.platform ? SHORT[it.platform] : "—"}</span> <span className="opacity-70">{hourLabel(it.at)}</span>
                    <div className="truncate">{it.title}</div>
                    {it.sub && <div className="truncate opacity-70">{it.sub}</div>}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
