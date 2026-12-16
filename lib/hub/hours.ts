// Opening hours: parsing the stored JSON defensively and formatting it for people.

import type { HubDay, HubHours } from "./types";

export const DAYS: HubDay[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const DAY_LABELS: Record<HubDay, string> = {
  mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday",
};
export const SCHEMA_DAYS: Record<HubDay, string> = {
  mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday",
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Keeps only well-formed "HH:MM" ranges whose end is after their start. */
export function cleanHours(raw: unknown): HubHours {
  const out: HubHours = {};
  if (!raw || typeof raw !== "object") return out;
  for (const day of DAYS) {
    const ranges = (raw as Record<string, unknown>)[day];
    if (!Array.isArray(ranges)) continue;
    const ok = ranges.filter(
      (r): r is [string, string] =>
        Array.isArray(r) && r.length === 2 && TIME.test(String(r[0])) && TIME.test(String(r[1])) && r[0] < r[1],
    );
    if (ok.length) out[day] = ok;
  }
  return out;
}

export function hasHours(hours: HubHours): boolean {
  return DAYS.some((d) => (hours[d]?.length ?? 0) > 0);
}

/** "08:00" → "8:00 AM", "17:30" → "5:30 PM". */
export function formatTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  const suffix = h < 12 ? "AM" : "PM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** One line per day, e.g. ["Monday", "8:00 AM – 5:00 PM"] or ["Sunday", "Closed"]. */
export function hoursRows(hours: HubHours): [string, string][] {
  return DAYS.map((d) => {
    const ranges = hours[d] ?? [];
    const text = ranges.length ? ranges.map(([a, b]) => `${formatTime(a)} – ${formatTime(b)}`).join(", ") : "Closed";
    return [DAY_LABELS[d], text];
  });
}
