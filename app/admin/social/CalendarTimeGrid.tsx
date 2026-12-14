"use client";

import { useEffect, useRef } from "react";
import { slotTime } from "@/lib/social/calendarViews";

// Hour-by-hour grid for the Calendar's week and day views. Pure display: the
// caller supplies the days and the events already placed on them.

export interface GridEvent {
  id: string;
  date: Date;
  title: string;
  subtitle: string;
  status: string;
  /** Tailwind classes for the event's kind (dot colour). */
  dot: string;
  platformLabel?: string;
  icon?: React.ReactNode;
  href: string | null;
  movableId?: string;
}

const STATUS_STYLE: Record<string, string> = {
  posted: "bg-slate-100 border-slate-300 text-slate-600",
  failed: "bg-red-50 border-red-400 text-red-800",
  scheduled: "bg-sky-50 border-sky-400 text-sky-900",
  approved: "bg-sky-50 border-sky-400 text-sky-900",
  draft: "bg-amber-50 border-amber-300 text-amber-900",
};

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const hourName = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "AM" : "PM"}`;
const timeName = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

export default function CalendarTimeGrid({
  days,
  events,
  onReschedule,
  onError,
  onOpenDay,
}: {
  days: Date[];
  events: GridEvent[];
  onReschedule?: (id: string, scheduledAt: string) => Promise<void>;
  onError: (message: string) => void;
  /** Week view: clicking a day's header opens that day. */
  onOpenDay?: (day: Date) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const todayKey = dayKey(new Date());
  const single = days.length === 1;

  const cell = new Map<string, GridEvent[]>();
  for (const e of events) {
    const k = `${dayKey(e.date)}|${e.date.getHours()}`;
    cell.set(k, [...(cell.get(k) ?? []), e].sort((a, b) => a.date.getTime() - b.date.getTime()));
  }

  // Open at the first post of the range (or 7 AM) instead of midnight.
  const firstHour = events.length ? Math.min(...events.map((e) => e.date.getHours())) : 7;
  const rangeKey = days.map(dayKey).join();
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = Math.max(0, firstHour - 1) * 56;
    // Only re-scroll when the visible range changes, not on every event edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeKey]);

  const unscheduled = events.length === 0;

  return (
    <div className="rounded-lg border border-[#B8860B] overflow-hidden">
      <div ref={scroller} className="max-h-[640px] overflow-y-auto">
        <div className="grid border-b border-[#B8860B]/50 bg-slate-50 sticky top-0 z-10" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` }}>
          <div />
          {days.map((d) => {
            const isToday = dayKey(d) === todayKey;
            return (
              <div
                key={dayKey(d)}
                role={onOpenDay ? "button" : undefined}
                tabIndex={onOpenDay ? 0 : undefined}
                title={onOpenDay ? "Open this day" : undefined}
                onClick={onOpenDay ? () => onOpenDay(d) : undefined}
                onKeyDown={onOpenDay ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpenDay(d); } } : undefined}
                className={`px-2 py-1.5 text-center border-l border-slate-200 ${isToday ? "bg-sky-50" : ""} ${onOpenDay ? "cursor-pointer hover:bg-sky-100" : ""}`}
              >
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{d.toLocaleDateString(undefined, { weekday: "short" })}</div>
                <div className={`text-sm font-semibold ${isToday ? "text-sky-600" : "text-slate-700"}`}>{d.getDate()}</div>
              </div>
            );
          })}
        </div>
        {Array.from({ length: 24 }, (_, h) => (
          <div key={h} className="grid" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))`, minHeight: 56 }}>
            <div className="text-[10px] text-slate-400 text-right pr-2 pt-1 border-t border-slate-200">{hourName(h)}</div>
            {days.map((d) => {
              const list = cell.get(`${dayKey(d)}|${h}`) ?? [];
              return (
                <div
                  key={dayKey(d)}
                  className={`border-t border-l border-slate-200 p-0.5 space-y-0.5 ${dayKey(d) === todayKey ? "bg-sky-50/40" : ""}`}
                  onDragOver={onReschedule ? (e) => e.preventDefault() : undefined}
                  onDrop={
                    onReschedule
                      ? (e) => {
                          e.preventDefault();
                          const id = e.dataTransfer.getData("text/plain");
                          const ev = events.find((x) => x.movableId === id);
                          if (!ev) return;
                          const moved = slotTime(d, h, ev.date.getMinutes());
                          if (moved.getTime() === ev.date.getTime()) return;
                          onError("");
                          onReschedule(id, moved.toISOString()).catch((err: Error) => onError(err.message));
                        }
                      : undefined
                  }
                >
                  {list.map((e) => (
                    <div
                      key={e.id}
                      draggable={!!e.movableId && !!onReschedule}
                      onDragStart={(ev) => e.movableId && ev.dataTransfer.setData("text/plain", e.movableId)}
                      title={`${e.title} — ${e.subtitle}`}
                      className={`rounded border px-1.5 py-1 text-[11px] leading-tight ${STATUS_STYLE[e.status] ?? "bg-white border-slate-300 text-slate-700"} ${e.movableId && onReschedule ? "cursor-grab" : ""}`}
                    >
                      <div className="flex items-center gap-1">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${e.dot}`} />
                        {e.icon && <span className="w-3.5 h-3.5 shrink-0 [&_svg]:w-3.5 [&_svg]:h-3.5">{e.icon}</span>}
                        <span className="font-semibold tabular-nums">{timeName(e.date)}</span>
                        <span className="ml-auto capitalize opacity-70">{e.status.replace(/_/g, " ")}</span>
                      </div>
                      <div className={single ? "mt-0.5" : "truncate mt-0.5"}>
                        {e.href ? <a href={e.href} target="_blank" rel="noopener noreferrer" className="hover:underline">{e.title}</a> : e.title}
                      </div>
                      {single && <div className="opacity-70">{e.platformLabel ? `${e.platformLabel} · ` : ""}{e.subtitle}</div>}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {unscheduled && <p className="px-3 py-2 text-xs text-slate-400 border-t border-slate-100">Nothing in this {single ? "day" : "week"}.</p>}
    </div>
  );
}
