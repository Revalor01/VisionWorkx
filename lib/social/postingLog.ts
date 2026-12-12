// Posting log: every post that went out (posted) or didn't (failed), with the
// time it happened. Failures have no dedicated timestamp, so updated_at —
// stamped by publishPost when it marks a post failed — is the failure time.

export type LogOutcome = "posted" | "failed";

export interface LogRow {
  id: string;
  brand_id: string;
  platform: string;
  status: string;
  hook: string | null;
  caption: string;
  posted_at: string | null;
  updated_at: string;
  failure_reason: string | null;
}

export interface LogEntry {
  id: string;
  brandId: string;
  platform: string;
  outcome: LogOutcome;
  at: string;
  text: string;
  reason: string | null;
}

export function toLogEntry(r: LogRow): LogEntry | null {
  if (r.status !== "posted" && r.status !== "failed") return null;
  const outcome: LogOutcome = r.status;
  const at = outcome === "posted" ? (r.posted_at ?? r.updated_at) : r.updated_at;
  const text = (r.hook?.trim() || r.caption || "").replace(/\s+/g, " ").slice(0, 140);
  return { id: r.id, brandId: r.brand_id, platform: r.platform, outcome, at, text, reason: outcome === "failed" ? (r.failure_reason ?? "Unknown error") : null };
}

/** Merge rows into entries, newest first, capped at `limit`. */
export function buildLog(rows: LogRow[], limit: number): LogEntry[] {
  return rows
    .map(toLogEntry)
    .filter((e): e is LogEntry => e !== null)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}
