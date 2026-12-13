// Date helpers for the Calendar's week and day views (local time, like the month grid). Pure.

export type CalendarView = "month" | "week" | "day";

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Sunday of the week containing d (matches the month grid, which starts on Sunday). */
export function weekStart(d: Date): Date {
  return addDays(startOfDay(d), -d.getDay());
}

/** The days a view shows around a focus day. */
export function viewDays(view: Exclude<CalendarView, "month">, focus: Date): Date[] {
  if (view === "day") return [startOfDay(focus)];
  const s = weekStart(focus);
  return Array.from({ length: 7 }, (_, i) => addDays(s, i));
}

/** Step the focus day one page forward (+1) or back (-1). */
export function stepFocus(view: Exclude<CalendarView, "month">, focus: Date, dir: 1 | -1): Date {
  return addDays(focus, (view === "week" ? 7 : 1) * dir);
}

/** The time a post moves to when dropped on a day + hour cell: that slot, keeping its minutes. */
export function slotTime(day: Date, hour: number, minutes: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minutes);
}

export function rangeLabel(view: Exclude<CalendarView, "month">, days: Date[]): string {
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString(undefined, o);
  if (view === "day") return fmt(days[0], { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const a = days[0];
  const b = days[days.length - 1];
  return `${fmt(a, { month: "short", day: "numeric" })} – ${fmt(b, { month: "short", day: "numeric", year: "numeric" })}`;
}
