// Which approved videos are fresh and which have already gone into posts, for the monthly planner.
// A video that's been scheduled or posted rests for REST_DAYS before the plan fills a slot with it again on its
// own; the owner can still tick it by hand. Newest videos come first. Pure.

export const REST_DAYS = 30;
const DAY_MS = 86_400_000;

export interface VideoUse {
  videoId: string;
  /** When the post uses it: its publish time (or when it went out). */
  at: string;
}

export interface UsageInfo {
  /** Latest time it goes/went out in a post, or null if it's never been used. */
  lastUsedAt: string | null;
  uses: number;
}

/**
 * Usage per video from the posts that carry it. A 2-part series is used when either part is, so Part 2's posts
 * count for Part 1 (the one the planner picks). `part2ById` maps Part 1's id → Part 2's id.
 */
export function usageByVideo(uses: VideoUse[], part2ById: Record<string, string> = {}): Record<string, UsageInfo> {
  const part1Of: Record<string, string> = Object.fromEntries(Object.entries(part2ById).map(([p1, p2]) => [p2, p1]));
  const out: Record<string, UsageInfo> = {};
  for (const u of uses) {
    const id = part1Of[u.videoId] ?? u.videoId;
    const cur = (out[id] ??= { lastUsedAt: null, uses: 0 });
    cur.uses++;
    if (!cur.lastUsedAt || u.at > cur.lastUsedAt) cur.lastUsedAt = u.at;
  }
  return out;
}

/** May a video go into a slot at `at` without being picked by hand? Never used, or last used over REST_DAYS before. */
export function canAutoUse(lastUsedAt: string | null, at: Date): boolean {
  if (!lastUsedAt) return true;
  return new Date(lastUsedAt).getTime() + REST_DAYS * DAY_MS <= at.getTime();
}

/** The day a used video is free for the plan to reuse on its own (ISO date), or null when it has never been used. */
export function restsUntil(lastUsedAt: string | null): string | null {
  return lastUsedAt ? new Date(new Date(lastUsedAt).getTime() + REST_DAYS * DAY_MS).toISOString().slice(0, 10) : null;
}

export interface VideoLike {
  id: string;
  createdAt: string;
  lastUsedAt: string | null;
}

/** Newest first, fresh videos ahead of ones already used. */
export function orderVideos<T extends VideoLike>(videos: T[]): T[] {
  return [...videos].sort((a, b) => {
    const aFresh = a.lastUsedAt ? 1 : 0;
    const bFresh = b.lastUsedAt ? 1 : 0;
    if (aFresh !== bFresh) return aFresh - bFresh;
    return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
  });
}

/** The videos the plan may fall back on when the picked ones run out: every one not picked, in order. */
export function fallbackVideos<T extends VideoLike>(videos: T[], pickedIds: string[]): { id: string; lastUsedAt: string | null }[] {
  const picked = new Set(pickedIds);
  return orderVideos(videos.filter((v) => !picked.has(v.id))).map((v) => ({ id: v.id, lastUsedAt: v.lastUsedAt }));
}

export interface ApprovedAsset {
  id: string;
  brand_id: string;
  status: string;
  studio_product: string | null;
  series_id: string | null;
  raw_path: string;
}

/**
 * Approved videos the Plan tab can't show, with the reason, so "I approved 7 and see 4" has an answer. `shownIds` are
 * the ones offered (plus Part 2s of shown series); `part2Ids` are Part 2s of complete series. Pure.
 */
export function hiddenApproved(assets: ApprovedAsset[], opts: { kidsBrandIds: Set<string>; brandNames: Record<string, string>; shownIds: Set<string>; part2Ids: Set<string>; kids: string[] }): { name: string; reason: string }[] {
  const out: { name: string; reason: string }[] = [];
  for (const a of assets) {
    if (opts.shownIds.has(a.id) || opts.part2Ids.has(a.id)) continue;
    const name = a.raw_path.split("/").pop() ?? a.raw_path;
    let reason: string;
    if (opts.kidsBrandIds.has(a.brand_id)) reason = `made under ${opts.brandNames[a.brand_id] ?? "Revalor Kids"} (Kids is never in this plan)`;
    else if (a.studio_product && opts.kids.includes(a.studio_product)) reason = "a Kids video (Kids is never in this plan)";
    else if (a.status !== "ready" && a.status !== "posted") reason = `its status is ${a.status}, not Ready`;
    else if (a.series_id) reason = "its series isn't complete, or the other part isn't approved and Ready";
    else reason = "not available";
    out.push({ name, reason });
  }
  return out;
}
