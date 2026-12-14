// TikTok + YouTube post metrics from SocialAPI.ai (GET /v1/posts/metrics), turned into the numbers
// we store in social_content_metrics. Pure — the cron does the fetching.
//
// What each platform really reports (SocialAPI docs): TikTok = views, likes, comments, shares (saves is
// always 0, so we store null); YouTube = views, likes, comments (shares is always 0, so null). Neither
// gives reach or impressions. TikTok's counts lag 24–48h, so an all-zero reading on a fresh post is
// "not in yet", not a real zero.

export interface RawTarget {
  platform?: string;
  status?: string;
  metrics?: { likes?: number; comments?: number; shares?: number; saves?: number; views?: number } | null;
  error?: unknown;
}
export interface RawItem {
  post_id?: string;
  targets?: RawTarget[];
  error?: unknown;
}

export interface VideoMetrics {
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: null;
  videoViews: number | null;
  /** (likes + comments + shares) / views — views-based, not reach-based like Instagram. */
  engagementRate: number | null;
}

export const PENDING_HOURS = 48;
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/**
 * One post's row from a batch item, or null when SocialAPI had nothing usable (error item, no published
 * target, or all zeros on a post under 48h old, which means the platform hasn't counted it yet).
 */
export function toVideoMetrics(item: RawItem | undefined, platform: "tiktok" | "youtube", postedAt: string | null, now = Date.now()): VideoMetrics | null {
  const t = item?.targets?.find((x) => x.platform === platform && x.metrics) ?? item?.targets?.find((x) => x.metrics);
  const m = t?.metrics;
  if (!m) return null;
  const views = n(m.views);
  const likes = n(m.likes);
  const comments = n(m.comments);
  const shares = platform === "tiktok" ? n(m.shares) : null;
  const allZero = (views ?? 0) === 0 && (likes ?? 0) === 0 && (comments ?? 0) === 0 && (shares ?? 0) === 0;
  const ageH = postedAt ? (now - new Date(postedAt).getTime()) / 36e5 : Infinity;
  if (allZero && ageH < PENDING_HOURS) return null;
  const eng = (likes ?? 0) + (comments ?? 0) + (shares ?? 0);
  return { likes, comments, shares, saves: null, videoViews: views, engagementRate: views && views > 0 ? eng / views : null };
}

/** Splits a list into groups of at most `size` (SocialAPI reads up to 20 posts per call). */
export function chunk<T>(items: T[], size = 20): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
