"use client";

import { useMemo, useState } from "react";
import type { LinkedInPost, SocialBrand, SocialContent, SocialPlatform } from "@/lib/database.types";
import { FacebookIcon, InstagramIcon, TikTokIcon, YouTubeIcon } from "./PlatformIcons";
import { calendarStatus } from "@/lib/social/calendarStatus";
import { rangeLabel, startOfDay, stepFocus, viewDays, type CalendarView } from "@/lib/social/calendarViews";
import CalendarTimeGrid from "./CalendarTimeGrid";

// video_jobs belongs to the separate revalor-video repo and isn't in this
// repo's generated Database types (see page.tsx) - defined by hand here to
// match revalor-video's src/types.ts / migrations 003-004.
export interface VideoJobCalendarRow {
  id: string;
  topic: string;
  product: string;
  status: "queued" | "running" | "done" | "failed" | "approved" | "rejected";
  created_at: string;
  completed_at: string | null;
  published_at: string | null;
  youtube_url: string | null;
}

export interface BlogPostCalendarRow {
  id: string;
  product: string;
  title: string;
  status: "draft" | "published";
  auto_published: boolean;
  created_at: string;
  published_at: string | null;
}

export interface CampaignCalendarRow {
  id: string;
  product: string;
  channel: "email" | "push" | "sms";
  subject: string;
  status: string;
  created_at: string;
  sent_at: string | null;
  run_at: string | null;
}

type ActivityKind = "social" | "renaissance" | "linkedin" | "video" | "blog" | "campaign";

interface ActivityEvent {
  id: string;
  kind: ActivityKind;
  date: Date;
  title: string;
  subtitle: string;
  status: string;
  href: string | null;
  /** Only set for kind === "social" - which channel the post went/goes out on. */
  platform?: SocialPlatform;
  /** The social_content id, when the post can be dragged to another day (our own, not posted yet). */
  movableId?: string;
}

const KIND_LABEL: Record<ActivityKind, string> = {
  social: "Social",
  renaissance: "Campaign post",
  linkedin: "LinkedIn",
  video: "Video",
  blog: "SEO",
  campaign: "Campaign",
};

const KIND_DOT: Record<ActivityKind, string> = {
  social: "bg-sky-400",
  renaissance: "bg-purple-500",
  linkedin: "bg-blue-700",
  video: "bg-violet-400",
  blog: "bg-green-400",
  campaign: "bg-amber-400",
};

const KIND_BADGE: Record<ActivityKind, string> = {
  social: "bg-sky-100 text-sky-700",
  renaissance: "bg-purple-100 text-purple-800",
  linkedin: "bg-blue-100 text-blue-800",
  video: "bg-violet-100 text-violet-700",
  blog: "bg-green-100 text-green-700",
  campaign: "bg-amber-100 text-amber-700",
};

const LINKEDIN_PRODUCT_LABEL: Record<string, string> = {
  visionworkx: "VisionWorkx Modules",
  proactive: "Proactive",
  revalor_consulting: "Revalor Consulting",
  revalor: "Revalor LLC",
};

const PLATFORM_LABEL: Record<SocialPlatform, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
};

function PlatformIcon({ platform, uid }: { platform: SocialPlatform; uid: string }) {
  switch (platform) {
    case "facebook":
      return <FacebookIcon />;
    case "instagram":
      return <InstagramIcon uid={uid} />;
    case "tiktok":
      return <TikTokIcon />;
    case "youtube":
      return <YouTubeIcon />;
  }
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// new Date("YYYY-MM-DD") parses as UTC midnight, which can render as the
// previous day in timezones behind UTC - build the Date from local parts.
function parseDayKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

export default function CalendarTab({
  brands,
  content,
  blogPosts,
  campaigns,
  videoJobs,
  linkedinPosts = [],
  campaignPostNames = {},
  onReschedule,
}: {
  linkedinPosts?: LinkedInPost[];
  // social_content ids Renaissance campaigns created → the campaign's name.
  campaignPostNames?: Record<string, string>;
  // Drag a not-yet-posted post to another day: called with the post id and its new time (ISO).
  onReschedule?: (id: string, scheduledAt: string) => Promise<void>;
  brands: SocialBrand[];
  content: SocialContent[];
  blogPosts: BlogPostCalendarRow[];
  campaigns: CampaignCalendarRow[];
  videoJobs: VideoJobCalendarRow[];
}) {
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [view, setView] = useState<CalendarView>("month");
  // The day the week and day views are centred on.
  const [focusDay, setFocusDay] = useState(() => startOfDay(new Date()));
  const [moveError, setMoveError] = useState("");
  const [activeKinds, setActiveKinds] = useState<Set<ActivityKind>>(
    () => new Set<ActivityKind>(["social", "renaissance", "linkedin", "video", "blog", "campaign"])
  );

  function toggleKind(k: ActivityKind) {
    setActiveKinds((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  }

  const events = useMemo<ActivityEvent[]>(() => {
    const out: ActivityEvent[] = [];

    for (const c of content) {
      const dateStr = c.scheduled_at ?? c.posted_at ?? c.created_at;
      if (!dateStr) continue;
      const campaignName = campaignPostNames[c.id];
      out.push({
        id: `social-${c.id}`,
        kind: campaignName ? "renaissance" : "social",
        date: new Date(dateStr),
        title: truncate(c.hook || c.caption, 60),
        subtitle: campaignName ? `Campaign: ${campaignName}` : c.month_plan_id ? `${brands.find((b) => b.id === c.brand_id)?.name ?? "—"} · monthly plan` : brands.find((b) => b.id === c.brand_id)?.name ?? "—",
        status: calendarStatus(c),
        href: null,
        platform: c.platform,
        // Campaign posts belong to Renaissance and posts already out can't move; only ones with a time can be dropped elsewhere.
        movableId: !campaignName && c.scheduled_at && (c.status === "draft" || c.status === "approved" || c.status === "scheduled") ? c.id : undefined,
      });
    }

    // LinkedIn (Zapier → Revalor LLC page + personal profile). Drafts with no
    // time aren't on the calendar; approved-but-unscheduled show on creation day.
    for (const p of linkedinPosts) {
      const dateStr = p.posted_at ?? p.scheduled_at ?? (p.status === "approved" ? p.created_at : null);
      if (!dateStr) continue;
      out.push({
        id: `linkedin-${p.id}`,
        kind: "linkedin",
        date: new Date(dateStr),
        title: truncate(p.hook || p.caption, 60),
        subtitle: `LinkedIn · ${LINKEDIN_PRODUCT_LABEL[p.product] ?? p.product} · page + profile`,
        status: p.status === "posted" ? "posted" : p.scheduled_at ? "scheduled" : "approved",
        href: null,
      });
    }

    for (const v of videoJobs) {
      const dateStr = v.published_at ?? v.completed_at ?? v.created_at;
      if (!dateStr) continue;
      out.push({
        id: `video-${v.id}`,
        kind: "video",
        date: new Date(dateStr),
        title: truncate(v.topic, 60),
        subtitle: `Video · ${v.product}`,
        status: v.status,
        href: v.youtube_url,
      });
    }

    for (const b of blogPosts) {
      const dateStr = b.published_at ?? b.created_at;
      if (!dateStr) continue;
      out.push({
        id: `blog-${b.id}`,
        kind: "blog",
        date: new Date(dateStr),
        title: truncate(b.title, 60),
        subtitle: `SEO · ${b.product}`,
        status: b.status,
        href: null,
      });
    }

    for (const m of campaigns) {
      const dateStr = m.sent_at ?? m.run_at ?? m.created_at;
      if (!dateStr) continue;
      out.push({
        id: `campaign-${m.id}`,
        kind: "campaign",
        date: new Date(dateStr),
        title: truncate(m.subject, 60),
        subtitle: `${m.channel} · ${m.product}`,
        status: m.status,
        href: null,
      });
    }

    return out;
  }, [content, linkedinPosts, videoJobs, blogPosts, campaigns, brands, campaignPostNames]);

  const filteredEvents = useMemo(() => events.filter((e) => activeKinds.has(e.kind)), [events, activeKinds]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, ActivityEvent[]>();
    for (const e of filteredEvents) {
      const key = dayKey(e.date);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(e);
    }
    return map;
  }, [filteredEvents]);

  const calendarCells = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const startOffset = firstOfMonth.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (Date | null)[] = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [calendarMonth]);

  const todayKey = dayKey(new Date());
  const selectedDayEvents = (selectedDay ? eventsByDay.get(selectedDay) ?? [] : []).sort(
    (a, b) => a.date.getTime() - b.date.getTime()
  );

  const monthCounts = useMemo(() => {
    const counts: Record<ActivityKind, number> = { social: 0, renaissance: 0, linkedin: 0, video: 0, blog: 0, campaign: 0 };
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const shown = view === "month" ? null : new Set(viewDays(view, focusDay).map(dayKey));
    for (const e of filteredEvents) {
      const inRange = shown ? shown.has(dayKey(e.date)) : e.date.getFullYear() === year && e.date.getMonth() === month;
      if (inRange) counts[e.kind]++;
    }
    return counts;
  }, [filteredEvents, calendarMonth, view, focusDay]);

  const timeDays = useMemo(() => (view === "month" ? [] : viewDays(view, focusDay)), [view, focusDay]);
  const timeEvents = useMemo(() => {
    const shown = new Set(timeDays.map(dayKey));
    return filteredEvents
      .filter((e) => shown.has(dayKey(e.date)))
      .map((e) => ({
        id: e.id,
        date: e.date,
        title: e.title,
        subtitle: e.subtitle,
        status: e.status,
        dot: KIND_DOT[e.kind],
        platformLabel: e.platform ? PLATFORM_LABEL[e.platform] : undefined,
        icon: e.platform ? <PlatformIcon platform={e.platform} uid={`tg-${e.id}`} /> : undefined,
        href: e.href,
        movableId: e.movableId,
      }));
  }, [filteredEvents, timeDays]);

  function changeView(next: CalendarView) {
    if (next !== "month") {
      // Open on the selected day, else today if it is in the month on screen, else the 1st of it.
      const today = startOfDay(new Date());
      const inMonth = today.getFullYear() === calendarMonth.getFullYear() && today.getMonth() === calendarMonth.getMonth();
      setFocusDay(selectedDay ? parseDayKey(selectedDay) : view === "month" ? (inMonth ? today : calendarMonth) : focusDay);
    } else {
      setCalendarMonth(new Date(focusDay.getFullYear(), focusDay.getMonth(), 1));
    }
    setView(next);
  }

  function step(dir: 1 | -1) {
    if (view === "month") setCalendarMonth((m) => new Date(m.getFullYear(), m.getMonth() + dir, 1));
    else setFocusDay((f) => stepFocus(view, f, dir));
  }

  function goToday() {
    const today = startOfDay(new Date());
    setFocusDay(today);
    setCalendarMonth(new Date(today.getFullYear(), today.getMonth(), 1));
  }

  return (
    <section className="rounded-xl border-2 border-[#B8860B] bg-white p-4">
      <div className="flex justify-between items-center mb-4 flex-wrap gap-3">
        <h2 className="text-lg font-semibold text-[#1A3A5C]">Activity Calendar</h2>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(KIND_LABEL) as ActivityKind[]).map((k) => (
            <button
              key={k}
              onClick={() => toggleKind(k)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${
                activeKinds.has(k) ? "bg-white border-[#B8860B] text-slate-700" : "bg-slate-100 border-slate-200 text-slate-400"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${KIND_DOT[k]}`} />
              {KIND_LABEL[k]} ({monthCounts[k]})
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex gap-1 bg-white border border-[#B8860B] rounded-lg p-1">
          {(["month", "week", "day"] as CalendarView[]).map((v) => (
            <button
              key={v}
              onClick={() => changeView(v)}
              className={`px-3 py-1 rounded-md text-sm font-medium capitalize transition-colors ${view === v ? "bg-[#1A3A5C] text-white" : "text-slate-500 hover:bg-slate-100"}`}
            >
              {v}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => step(-1)} className="text-sm text-slate-500 hover:text-[#1A3A5C] px-2">← Prev</button>
          <p className="text-sm font-semibold text-[#1A3A5C] min-w-48 text-center">
            {view === "month" ? calendarMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" }) : rangeLabel(view, timeDays)}
          </p>
          <button onClick={() => step(1)} className="text-sm text-slate-500 hover:text-[#1A3A5C] px-2">Next →</button>
        </div>
        <button onClick={goToday} className="text-sm text-[#1A3A5C] border border-[#B8860B] rounded-lg px-3 py-1 hover:bg-slate-50">Today</button>
      </div>

      {moveError && <p className="text-sm text-red-600 mb-2">{moveError}</p>}
      {onReschedule && <p className="text-[11px] text-slate-400 mb-2">Drag a post that hasn&apos;t gone out yet to {view === "month" ? "another day" : "another time slot"} to move it. Campaign posts are managed in Renaissance.</p>}
      {view !== "month" && <CalendarTimeGrid days={timeDays} events={timeEvents} onReschedule={onReschedule} onError={setMoveError} />}
      {view === "month" && <div className="grid grid-cols-7 gap-1 mb-4 rounded-lg border border-[#B8860B] p-2">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <div key={d} className="text-center text-[10px] font-semibold uppercase tracking-wide text-slate-400 py-1">
            {d}
          </div>
        ))}
        {calendarCells.map((date, i) => {
          if (!date) return <div key={i} className="min-h-[84px] rounded-lg" />;
          const key = dayKey(date);
          const dayEvents = eventsByDay.get(key) ?? [];
          const isToday = key === todayKey;
          const isSelected = key === selectedDay;
          return (
            <div
              key={i}
              role="button"
              tabIndex={0}
              onClick={() => setSelectedDay(key === selectedDay ? null : key)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setSelectedDay(key === selectedDay ? null : key);
                }
              }}
              onDragOver={onReschedule ? (e) => e.preventDefault() : undefined}
              onDrop={
                onReschedule
                  ? (e) => {
                      e.preventDefault();
                      const id = e.dataTransfer.getData("text/plain");
                      const ev = events.find((x) => x.movableId === id);
                      if (!ev || dayKey(ev.date) === key) return;
                      // Same time of day, new day.
                      const moved = new Date(date.getFullYear(), date.getMonth(), date.getDate(), ev.date.getHours(), ev.date.getMinutes());
                      setMoveError("");
                      onReschedule(id, moved.toISOString()).catch((err: Error) => setMoveError(err.message));
                    }
                  : undefined
              }
              className={`cursor-pointer min-h-[84px] rounded-lg border p-1.5 text-left align-top transition-colors ${
                isSelected
                  ? "border-purple-500 bg-purple-50"
                  : isToday
                    ? "border-2 border-[#B8860B] bg-sky-50"
                    : "border-[#B8860B]/50 bg-white hover:border-[#B8860B]"
              }`}
            >
              <span className={`text-xs ${isToday ? "text-sky-600 font-semibold" : "text-slate-500"}`}>
                {date.getDate()}
              </span>
              <div className="mt-1 space-y-0.5">
                {dayEvents.slice(0, 3).map((e) => (
                  <div
                    key={e.id}
                    className={`flex items-center gap-1 ${e.movableId && onReschedule ? "cursor-grab" : ""}`}
                    draggable={!!e.movableId && !!onReschedule}
                    onDragStart={(ev) => e.movableId && ev.dataTransfer.setData("text/plain", e.movableId)}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${KIND_DOT[e.kind]}`} />
                    <span className="text-[10px] text-slate-500 truncate">{e.title}</span>
                  </div>
                ))}
                {dayEvents.length > 3 && <p className="text-[10px] text-slate-400">+{dayEvents.length - 3} more</p>}
              </div>
            </div>
          );
        })}
      </div>}

      {view === "month" && selectedDay && (
        <div className="rounded-lg border border-[#B8860B] p-3">
          <p className="text-sm font-semibold text-[#1A3A5C] mb-3">
            {parseDayKey(selectedDay).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
            {selectedDayEvents.length === 0 && <span className="text-slate-400 font-normal"> — nothing that day</span>}
          </p>
          <div className="space-y-2">
            {selectedDayEvents.map((e) => (
              <div key={e.id} className="bg-white border border-[#B8860B] rounded-lg p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className={`text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded ${KIND_BADGE[e.kind]}`}>
                      {KIND_LABEL[e.kind]}
                    </span>
                    {e.platform && (
                      <span className="flex items-center gap-1 text-xs font-medium text-slate-600">
                        <span className="w-4 h-4 shrink-0 [&_svg]:w-4 [&_svg]:h-4">
                          <PlatformIcon platform={e.platform} uid={e.id} />
                        </span>
                        {PLATFORM_LABEL[e.platform]}
                      </span>
                    )}
                    <span className="text-xs text-slate-400">{e.subtitle}</span>
                  </div>
                  <p className="text-sm text-slate-700 truncate" title={e.title}>
                    {e.href ? (
                      <a href={e.href} target="_blank" rel="noopener noreferrer" className="hover:underline">
                        {e.title}
                      </a>
                    ) : (
                      e.title
                    )}
                  </p>
                </div>
                <span className="text-xs text-slate-500 capitalize whitespace-nowrap">{e.status.replace(/_/g, " ")}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
