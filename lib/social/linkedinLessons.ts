import type { LinkedInLesson } from "@/lib/database.types";

// Pure helpers for the personal "AI in Practice" lesson series. Kept free of
// Supabase so they're easy to unit-test; the routes do the I/O.

/** The next number in the series: one past the highest so far, or 1. */
export function nextLessonNumber(existing: Pick<LinkedInLesson, "lesson_number">[]): number {
  return existing.reduce((max, l) => Math.max(max, l.lesson_number), 0) + 1;
}

/**
 * Short labels of what's already been covered, newest first, so the generator
 * can pick a NEW technique instead of repeating one. Prefers the lesson's
 * topic; falls back to its hook; skips blanks and de-dupes.
 */
export function coveredTopics(
  existing: Pick<LinkedInLesson, "topic" | "hook" | "lesson_number">[],
  limit = 15,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of [...existing].sort((a, b) => b.lesson_number - a.lesson_number)) {
    const label = (l.topic ?? l.hook ?? "").trim();
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label);
    if (out.length >= limit) break;
  }
  return out;
}
