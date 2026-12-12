import type { SocialPlatform, SocialVideoProduct } from "@/lib/database.types";
import type { CampaignWindow } from "@/lib/social/campaignPosts";
import { productBlocked } from "@/lib/social/campaignPosts";
import { canAutoUse } from "@/lib/social/videoUsage";

// Monthly content planner (Social > Plan). Pure: turns the owner's choices into a
// list of dated slots. The build endpoint (lib/social/monthPlanBuild) fills the
// slots with written posts; nothing here touches the database or the network.
//
// Scope, by the owner's decision: the plan runs on the "Revalor LLC" brand and can
// promote every Revalor product EXCEPT the kids apps (Chorebit, FeelFlow, MindBit).
// That rule lives here, in code — a kids product can't be selected, can't ride in on
// an approved video, and never reaches the generator.

export const PLANNER_BRAND_NAME = "Revalor LLC";

export const KIDS_PRODUCTS: SocialVideoProduct[] = ["chorebit", "feelflow", "mindbit"];

/** Everything the planner may promote. "revalor" = the company as a whole (no single product). */
export const PLANNER_PRODUCTS: SocialVideoProduct[] = ["visionworkx", "proactive", "revalor_consulting", "sanctum"];

/** Text-and-image posts only go where they can publish on their own. TikTok and YouTube need a video. */
export const TEXT_PLATFORMS: SocialPlatform[] = ["facebook", "instagram"];
export const VIDEO_PLATFORMS: SocialPlatform[] = ["facebook", "instagram", "tiktok", "youtube"];
/** A video goes to all of these together, at the same time (whichever of them the plan has picked). */
export const VIDEO_TOGETHER_PLATFORMS: SocialPlatform[] = ["facebook", "instagram", "tiktok"];

export const MAX_POSTS_PER_WEEK = 14;
export const MAX_VIDEOS_PER_WEEK = 7;
const MAX_THEME_LENGTH = 120;

/** Preferred posting hours (UTC), the same ones the daily autopilot uses. */
const HOURS_UTC = [14, 17, 20];
const DAY_MS = 86_400_000;

export interface PlanConfig {
  products: SocialVideoProduct[];
  platforms: SocialPlatform[];
  postsPerWeek: number;
  videosPerWeek: number;
  /** Optional theme per week, keyed by the week's index ("0", "1", …). */
  weekThemes: Record<string, string>;
  /** Approved videos the owner picked for this month. */
  videoAssetIds: string[];
  /** When there are fewer picked videos than video slots, reuse them instead of leaving slots empty. */
  reuseVideos: boolean;
  /** When the picked videos run out, fill empty video slots with other approved videos (newest first; ones used in the last 30 days rest). */
  fillWithOthers: boolean;
  /** Also write about a product while a Renaissance campaign is promoting it (off: the campaign has it covered). */
  includeCampaignProducts: boolean;
}

/** What Renaissance campaigns already have in the month, so the plan fills only the empty spots. */
export interface CampaignContext {
  windows: CampaignWindow[];
  /** Campaign posts already scheduled (any platform). */
  posts: { at: string; platform: SocialPlatform }[];
}

export interface PlanSlot {
  week: number;
  /** ISO time the post goes out. */
  at: string;
  platform: SocialPlatform;
  product: SocialVideoProduct;
  kind: "post" | "video";
  /** For a video slot: the approved video placed here, or null when none was available. */
  videoAssetId: string | null;
  /** Set when the video is one part of a 2-part series (Part 2 goes out the day after Part 1). */
  part?: 1 | 2;
  /** Set on the extra copies of a video slot: the same video at the same time on another platform. The first platform's slot carries the writing; these reuse it. */
  alsoOn?: true;
}

export interface MonthWeek {
  index: number;
  /** UTC midnight of the first day of this 7-day block. */
  start: Date;
  days: number;
}

export function isPlannerProduct(p: unknown): p is SocialVideoProduct {
  return typeof p === "string" && (PLANNER_PRODUCTS as string[]).includes(p);
}

export function isKidsProduct(p: unknown): boolean {
  return typeof p === "string" && (KIDS_PRODUCTS as string[]).includes(p);
}

/** "YYYY-MM" → year and zero-based month, or null if malformed. */
export function parseMonth(month: string): { year: number; monthIndex: number } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  return m ? { year: Number(m[1]), monthIndex: Number(m[2]) - 1 } : null;
}

/** The month cut into 7-day blocks from the 1st (the last block is shorter). */
export function monthWeeks(month: string): MonthWeek[] {
  const parsed = parseMonth(month);
  if (!parsed) return [];
  const total = new Date(Date.UTC(parsed.year, parsed.monthIndex + 1, 0)).getUTCDate();
  const weeks: MonthWeek[] = [];
  for (let day = 1, i = 0; day <= total; day += 7, i++) {
    weeks.push({ index: i, start: new Date(Date.UTC(parsed.year, parsed.monthIndex, day)), days: Math.min(7, total - day + 1) });
  }
  return weeks;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Dec 1–7" */
export function weekLabel(week: MonthWeek): string {
  const end = new Date(week.start.getTime() + (week.days - 1) * DAY_MS);
  const name = MONTH_NAMES[week.start.getUTCMonth()];
  return `${name} ${week.start.getUTCDate()}–${end.getUTCDate()}`;
}

const clampInt = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
};

/**
 * Raw request body → a safe PlanConfig. Products are cut to the allowed list (kids never pass); platforms to the connected ones; videos
 * to the approved, non-kids videos of this brand. Returns what was dropped so the screen can say so.
 */
export function normalizeConfig(
  raw: unknown,
  allowed: { connectedPlatforms: SocialPlatform[]; eligibleVideoIds: string[] },
): { config: PlanConfig; droppedProducts: string[] } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;

  const askedProducts = Array.isArray(r.products) ? (r.products as unknown[]) : [];
  const products: SocialVideoProduct[] = [];
  const droppedProducts: string[] = [];
  for (const p of askedProducts) {
    if (!isPlannerProduct(p)) {
      if (typeof p === "string") droppedProducts.push(p);
      continue;
    }
    if (!products.includes(p)) products.push(p);
  }

  const platforms = (Array.isArray(r.platforms) ? (r.platforms as unknown[]) : []).filter(
    (p, i, all): p is SocialPlatform => typeof p === "string" && allowed.connectedPlatforms.includes(p as SocialPlatform) && all.indexOf(p) === i,
  );

  const themesIn = r.weekThemes && typeof r.weekThemes === "object" ? (r.weekThemes as Record<string, unknown>) : {};
  const weekThemes: Record<string, string> = {};
  for (const [k, v] of Object.entries(themesIn)) {
    if (/^\d+$/.test(k) && typeof v === "string" && v.trim()) weekThemes[k] = v.trim().slice(0, MAX_THEME_LENGTH);
  }

  const eligible = new Set(allowed.eligibleVideoIds);
  const videoAssetIds = (Array.isArray(r.videoAssetIds) ? (r.videoAssetIds as unknown[]) : []).filter(
    (id, i, all): id is string => typeof id === "string" && eligible.has(id) && all.indexOf(id) === i,
  );

  return {
    config: {
      products,
      platforms,
      postsPerWeek: clampInt(r.postsPerWeek, 0, MAX_POSTS_PER_WEEK, 5),
      videosPerWeek: clampInt(r.videosPerWeek, 0, MAX_VIDEOS_PER_WEEK, 1),
      weekThemes,
      videoAssetIds,
      reuseVideos: r.reuseVideos === true,
      includeCampaignProducts: r.includeCampaignProducts === true,
      fillWithOthers: r.fillWithOthers !== false,
    },
    droppedProducts,
  };
}

/** Why a config can't be built yet, or null when it can. */
export function configProblem(config: PlanConfig): string | null {
  if (config.products.length === 0) return "Pick at least one product to promote.";
  if (config.postsPerWeek > 0 && !config.platforms.some((p) => TEXT_PLATFORMS.includes(p))) {
    return "Pick Facebook or Instagram for the written posts (TikTok and YouTube only carry videos).";
  }
  if (config.postsPerWeek === 0 && config.videosPerWeek === 0) return "Set at least one post or video per week.";
  if (config.videosPerWeek > 0 && !config.platforms.some((p) => VIDEO_PLATFORMS.includes(p))) return "Pick a platform for the videos.";
  return null;
}

/** The days of a week block that are still ahead of `now` (a slot must be in the future). */
function futureDays(week: MonthWeek, now: Date): Date[] {
  const days: Date[] = [];
  for (let d = 0; d < week.days; d++) {
    const day = new Date(week.start.getTime() + d * DAY_MS);
    // The earliest slot of the day is HOURS_UTC[0]; a day whose first slot has passed is gone.
    if (day.getTime() + HOURS_UTC[0] * 3_600_000 > now.getTime()) days.push(day);
  }
  return days;
}

const dayKeyUtc = (d: Date): string => d.toISOString().slice(0, 10);

/** How many of `perWeek` fall in a week with `daysLeft` usable days (same daily rate; at least 1 when asked for any). */
function scaledCount(perWeek: number, daysLeft: number): number {
  if (perWeek <= 0 || daysLeft <= 0) return 0;
  return Math.max(1, Math.round((perWeek * daysLeft) / 7));
}

/**
 * The month as dated slots. Post slots rotate through the chosen products and the text platforms;
 * video slots rotate through the video platforms and carry the picked approved videos in order
 * (empty when none is left, unless reuse is on). Days already past are skipped. Pure and deterministic.
 */
export function buildSlots(
  config: PlanConfig,
  month: string,
  /** Product of each eligible video (studio_product), by video id. Unknown → company-wide. */
  videoProductById: Record<string, SocialVideoProduct | null>,
  now: Date = new Date(),
  campaign?: CampaignContext,
  /** 2-part series among the picked videos: Part 1's id → Part 2's id. Both parts take consecutive days. */
  part2ById: Record<string, string> = {},
  /** Videos to fall back on when the picked ones run out, in order (see videoUsage.fallbackVideos). */
  fallback: { id: string; lastUsedAt: string | null }[] = [],
): PlanSlot[] {
  const products = config.products.filter((p) => isPlannerProduct(p));
  const textPlatforms = config.platforms.filter((p) => TEXT_PLATFORMS.includes(p));
  const videoPlatforms = config.platforms.filter((p) => VIDEO_PLATFORMS.includes(p));
  const slots: PlanSlot[] = [];

  const parsedMonth = parseMonth(month);
  const monthEndMs = parsedMonth ? Date.UTC(parsedMonth.year, parsedMonth.monthIndex + 1, 1) : 0;
  const windows = config.includeCampaignProducts ? [] : campaign?.windows ?? [];
  const campaignPosts = campaign?.posts ?? [];
  // Days where a campaign already posts on a platform: the plan keeps off those.
  const occupied = new Set(campaignPosts.map((p) => `${p.platform}|${dayKeyUtc(new Date(p.at))}`));

  let postCounter = 0;
  let videoCounter = 0;
  let videoPointer = 0;
  const usedFallback = new Set<string>();

  for (const week of monthWeeks(month)) {
    const days = futureDays(week, now);
    if (days.length === 0) continue;

    const dayAt = (day: Date, hour: number) => new Date(day.getTime() + hour * 3_600_000).toISOString();

    // Written posts: spread evenly over the usable days, up to 3 a day at the preferred hours.
    // Campaign posts already scheduled this week count toward the quota, so the plan only fills what's left.
    const weekEnd = week.start.getTime() + week.days * DAY_MS;
    const campaignThisWeek = campaignPosts.filter((p) => {
      const t = new Date(p.at).getTime();
      return t > now.getTime() && t >= week.start.getTime() && t < weekEnd && TEXT_PLATFORMS.includes(p.platform);
    }).length;
    const wanted = products.length && textPlatforms.length ? Math.min(scaledCount(config.postsPerWeek, days.length), days.length * HOURS_UTC.length) : 0;
    const postCount = Math.max(0, wanted - campaignThisWeek);
    const perDay = new Map<number, number>();
    for (let k = 0; k < postCount; k++) {
      const firstDay = Math.min(days.length - 1, Math.floor(((k + 0.5) * days.length) / postCount));
      // Nudge to a day where some text platform and a posting hour are free (campaign posts keep their spots).
      let placed: { dayIdx: number; platform: SocialPlatform; nth: number } | null = null;
      for (let step = 0; step < days.length && !placed; step++) {
        const dayIdx = (firstDay + step) % days.length;
        const nth = perDay.get(dayIdx) ?? 0;
        if (nth >= HOURS_UTC.length) continue;
        for (let i = 0; i < textPlatforms.length && !placed; i++) {
          const platform = textPlatforms[(postCounter + i) % textPlatforms.length];
          if (!occupied.has(`${platform}|${dayKeyUtc(days[dayIdx])}`)) placed = { dayIdx, platform, nth };
        }
      }
      if (!placed) continue;
      const at = dayAt(days[placed.dayIdx], HOURS_UTC[placed.nth]);
      // Rotate through the products, skipping any a campaign is promoting at that moment.
      let product: SocialVideoProduct | null = null;
      for (let i = 0; i < products.length && !product; i++) {
        const candidate = products[(postCounter + i) % products.length];
        if (!productBlocked(windows, candidate, new Date(at))) product = candidate;
      }
      if (!product) continue;
      perDay.set(placed.dayIdx, placed.nth + 1);
      slots.push({ week: week.index, at, platform: placed.platform, product, kind: "post", videoAssetId: null });
      postCounter++;
    }

    // Videos: at most one a day, in the evening slot.
    const videoCount = videoPlatforms.length ? Math.min(scaledCount(config.videosPerWeek, days.length), days.length) : 0;
    for (let k = 0; k < videoCount; k++) {
      const dayIdx = Math.min(days.length - 1, Math.floor(((k + 0.5) * days.length) / videoCount));
      const picked = config.videoAssetIds;
      const eveningAt = dayAt(days[dayIdx], HOURS_UTC[HOURS_UTC.length - 1]);
      // A video goes to Facebook, Instagram and TikTok together (the ones this plan picked);
      // only when none of those is picked does it rotate through what's left (e.g. YouTube).
      const together = videoPlatforms.filter((p) => VIDEO_TOGETHER_PLATFORMS.includes(p));
      const targets = together.length > 0 ? together : [videoPlatforms[videoCounter % videoPlatforms.length]];
      const platform = targets[0];
      let videoAssetId: string | null = null;
      let fromFallback = false;
      if (picked.length > 0) {
        if (config.reuseVideos) videoAssetId = picked[videoPointer % picked.length];
        else if (videoPointer < picked.length) videoAssetId = picked[videoPointer];
      }
      // Picked videos ran out: use another approved video if it's fresh or last used over 30 days before this slot.
      if (!videoAssetId && config.fillWithOthers) {
        const next = fallback.find((f) => !usedFallback.has(f.id) && canAutoUse(f.lastUsedAt, new Date(eveningAt)));
        if (next) {
          videoAssetId = next.id;
          fromFallback = true;
        }
      }

      // A series needs the next day for Part 2. At the end of the month there isn't one, so the slot stays empty.
      const part2Id = videoAssetId ? part2ById[videoAssetId] : undefined;
      const part2Day = new Date(days[dayIdx].getTime() + DAY_MS);
      if (part2Id && part2Day.getTime() >= monthEndMs) videoAssetId = null;
      else if (fromFallback && videoAssetId) usedFallback.add(videoAssetId);
      else if (picked.length > 0) videoPointer++;

      const product = (videoAssetId && videoProductById[videoAssetId]) || "revalor";
      // An empty slot stays one slot; a filled one is copied to every other target platform.
      const everywhere = videoAssetId ? targets : [platform];
      everywhere.forEach((p, n) => {
        slots.push({ week: week.index, at: eveningAt, platform: p, product, kind: "video", videoAssetId, ...(videoAssetId && part2Id ? { part: 1 as const } : {}), ...(n > 0 ? { alsoOn: true as const } : {}) });
      });
      if (videoAssetId && part2Id) {
        targets.forEach((p, n) => {
          slots.push({
            week: Math.floor((part2Day.getUTCDate() - 1) / 7),
            at: dayAt(part2Day, HOURS_UTC[1]),
            platform: p,
            product,
            kind: "video",
            videoAssetId: part2Id,
            part: 2,
            ...(n > 0 ? { alsoOn: true as const } : {}),
          });
        });
      }
      videoCounter++;
    }
  }

  return slots.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.kind === b.kind ? 0 : a.kind === "post" ? -1 : 1));
}

export interface SlotSummary {
  posts: number;
  videos: number;
  videosFilled: number;
  byProduct: Record<string, number>;
  byPlatform: Record<string, number>;
  byWeek: Record<number, { posts: number; videos: number }>;
}

export function summarizeSlots(slots: PlanSlot[]): SlotSummary {
  const out: SlotSummary = { posts: 0, videos: 0, videosFilled: 0, byProduct: {}, byPlatform: {}, byWeek: {} };
  for (const s of slots) {
    const week = (out.byWeek[s.week] ??= { posts: 0, videos: 0 });
    if (s.part === 2 || s.alsoOn) {
      // Part 2 of a series, or the same video on another platform: it adds a post, not another slot.
      out.byProduct[s.product] = (out.byProduct[s.product] ?? 0) + 1;
      out.byPlatform[s.platform] = (out.byPlatform[s.platform] ?? 0) + 1;
      continue;
    }
    if (s.kind === "post") {
      out.posts++;
      week.posts++;
    } else {
      out.videos++;
      week.videos++;
      if (s.videoAssetId) out.videosFilled++;
    }
    // An empty video slot isn't a post yet — it counts only once a video is placed.
    if (s.kind === "post" || s.videoAssetId) {
      out.byProduct[s.product] = (out.byProduct[s.product] ?? 0) + 1;
      out.byPlatform[s.platform] = (out.byPlatform[s.platform] ?? 0) + 1;
    }
  }
  return out;
}

/**
 * Should the daily autopilot (cron social-generate) skip a brand because a monthly plan covers it?
 * Yes while that brand has a plan for the current month that has been written (built) or approved.
 * A plan still being set up, or archived, doesn't count. Pure.
 */
export function planStandsDown(plans: { brand_id: string; month: string; status: string }[], brandId: string, now: Date): boolean {
  const month = now.toISOString().slice(0, 7);
  return plans.some((p) => p.brand_id === brandId && p.month === month && (p.status === "built" || p.status === "approved"));
}
