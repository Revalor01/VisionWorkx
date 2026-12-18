// Display helpers for the Revalor Hub redesign: which page template a listing uses,
// monograms for listings without a logo, category tiles, and "open now" from hours.
// Pure (no I/O) so each rule is unit-tested.

import { DAYS, formatTime } from "./hours";
import type { HubDay, HubHours } from "./types";

/** The four business-page designs. */
export type PageDesign = "classic" | "bold" | "showcase" | "professional";

/**
 * The stored template_key still has three values (trades, professional, food_retail);
 * each one picks a page design. Anything else (an old or unknown key) gets Classic.
 */
export function pageDesign(templateKey: string | null | undefined): PageDesign {
  switch (templateKey) {
    case "trades":
      return "bold";
    case "professional":
      return "professional";
    case "food_retail":
      return "showcase";
    default:
      return "classic";
  }
}

/** Two-letter monogram: first letters of the first two words ("Harbor Line Plumbing" → "HL"). */
export function monogram(name: string): string {
  const words = name
    .replace(/&/g, " ")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** Alternating colours for the category tiles (blue tint, then peach tint). */
export function categoryTone(index: number): { tint: string; ink: string } {
  return index % 2 === 0 ? { tint: "#e8eefb", ink: "#0b1f4b" } : { tint: "#fdeee4", ink: "#8a3a15" };
}

/** Header band colour for a listing card, by page design. */
export function bandColor(design: PageDesign): string {
  switch (design) {
    case "bold":
      return "#b8572a";
    case "showcase":
      return "#8a3a15";
    case "professional":
      return "#0b1f4b";
    default:
      return "#24478c";
  }
}

const SHORT_DAY: Record<HubDay, string> = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };

/** "7:00 AM" → "7am", "5:30 PM" → "5:30pm". */
function compactTime(t: string): string {
  return formatTime(t).replace(":00", "").replace(" AM", "am").replace(" PM", "pm");
}

/** Runs of consecutive days with the same hours: "Mon–Fri 7am–6pm · Sat 8am–2pm". Empty when no hours. */
export function summarizeHours(hours: HubHours): string {
  const key = (d: HubDay) => (hours[d] ?? []).map(([a, b]) => `${compactTime(a)}–${compactTime(b)}`).join(", ");
  const runs: { days: HubDay[]; text: string }[] = [];
  for (const d of DAYS) {
    const text = key(d);
    if (!text) continue;
    const last = runs[runs.length - 1];
    const prev = last && DAYS.indexOf(last.days[last.days.length - 1]) === DAYS.indexOf(d) - 1;
    if (last && prev && last.text === text) last.days.push(d);
    else runs.push({ days: [d], text });
  }
  return runs
    .map((r) => `${r.days.length > 1 ? `${SHORT_DAY[r.days[0]]}–${SHORT_DAY[r.days[r.days.length - 1]]}` : SHORT_DAY[r.days[0]]} ${r.text}`)
    .join(" · ");
}

export type OpenState = { state: "open" | "later" | "closed" | "closed_today"; label: string; detail: string };

const WEEKDAY_TO_DAY: Record<string, HubDay> = { Mon: "mon", Tue: "tue", Wed: "wed", Thu: "thu", Fri: "fri", Sat: "sat", Sun: "sun" };

/** The weekday and "HH:MM" at `now` in a time zone. */
export function localClock(now: Date, timeZone: string): { day: HubDay; time: string } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { day: WEEKDAY_TO_DAY[get("weekday")] ?? "mon", time: `${get("hour")}:${get("minute")}` };
}

/** Whether the business is open right now, from its stored hours. Null when it has no hours. */
export function openState(hours: HubHours, now: Date, timeZone: string): OpenState | null {
  if (!DAYS.some((d) => (hours[d]?.length ?? 0) > 0)) return null;
  const { day, time } = localClock(now, timeZone);
  const today = hours[day] ?? [];
  if (today.length === 0) return { state: "closed_today", label: "Closed today", detail: "" };
  const range = (r: [string, string]) => `${formatTime(r[0])} – ${formatTime(r[1])}`;
  const current = today.find(([a, b]) => time >= a && time < b);
  if (current) return { state: "open", label: "Open now", detail: `until ${formatTime(current[1])}` };
  const next = today.find(([a]) => time < a);
  if (next) return { state: "later", label: "Opens today", detail: `at ${formatTime(next[0])}` };
  return { state: "closed", label: "Closed for today", detail: today.map(range).join(", ") };
}
