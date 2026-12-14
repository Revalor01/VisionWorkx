import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase";
import { getFacebookPostMetrics, getInstagramMediaMetrics, type PostMetrics } from "@/lib/social/meta";
import { snapshotPageFollowers } from "@/lib/social/pageFollowers";
import { getPostsMetrics } from "@/lib/social/socialApi";
import { toVideoMetrics, type VideoMetrics } from "@/lib/social/videoMetrics";

export const runtime = "nodejs";
export const maxDuration = 300;

// Snapshots per-post performance for everything posted in the last 21
// days (engagement keeps moving for ~2 weeks). Facebook + Instagram
// metrics come straight from the Graph API. TikTok/YouTube go through
// SocialAPI.ai's batch post-metrics read (views, likes, comments, and
// shares for TikTok; no reach), stored with views in video_views and a
// views-based engagement rate. Everything also gets our redirector's
// tracked_clicks.
const WINDOW_DAYS = 21;
const MAX_POSTS_PER_RUN = 150;

export async function GET(req: NextRequest) {
  if ((req.headers.get("authorization") ?? "") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const service = createServiceClient();
  const since = new Date(Date.now() - WINDOW_DAYS * 864e5).toISOString();
  const today = new Date().toISOString().slice(0, 10);

  const { data: posts } = await service
    .from("social_content")
    .select("id, brand_id, platform, platform_post_id, posted_at")
    .eq("status", "posted")
    .not("platform_post_id", "is", null)
    .gte("posted_at", since)
    .order("posted_at", { ascending: false })
    .limit(MAX_POSTS_PER_RUN);

  // Daily follower count per brand Page (Performance tab growth card). Never throws.
  const followerPages = await snapshotPageFollowers(service);
  if (!posts?.length) return NextResponse.json({ processed: 0, followerPages });

  // brand_id -> fb page token + ig business id (fetched once per brand)
  const brandCache = new Map<string, { token: string | null; igBusinessId: string | null }>();
  async function brandConn(brandId: string) {
    const hit = brandCache.get(brandId);
    if (hit) return hit;
    const [{ data: conn }, { data: brand }] = await Promise.all([
      service.from("social_connections").select("fb_page_access_token").eq("brand_id", brandId).maybeSingle(),
      service.from("social_brands").select("ig_business_id").eq("id", brandId).maybeSingle(),
    ]);
    const val = { token: conn?.fb_page_access_token ?? null, igBusinessId: brand?.ig_business_id ?? null };
    brandCache.set(brandId, val);
    return val;
  }

  // TikTok + YouTube: one batched SocialAPI read (20 ids per call). Never throws; a failed call just
  // leaves those posts with clicks only, and is reported in the response.
  const videoPosts = posts.filter((p) => (p.platform === "tiktok" || p.platform === "youtube") && p.platform_post_id);
  const video = videoPosts.length && process.env.SOCIALAPI_API_KEY
    ? await getPostsMetrics(videoPosts.map((p) => p.platform_post_id as string)).catch((e) => ({ items: new Map(), errors: [e instanceof Error ? e.message.slice(0, 300) : "metrics failed"] }))
    : { items: new Map(), errors: [] as string[] };
  let videoWithMetrics = 0;
  const videoNoData: string[] = [];

  let updated = 0;
  let withNative = 0;

  for (const post of posts) {
    // Our redirector clicks for this post (real humans only).
    const { data: linkRows } = await service
      .from("short_links")
      .select("id")
      .eq("social_content_id", post.id);
    let trackedClicks: number | null = null;
    if (linkRows?.length) {
      const ids = linkRows.map((r) => r.id);
      const { count } = await service
        .from("link_clicks")
        .select("id", { count: "exact", head: true })
        .in("short_link_id", ids)
        .eq("is_bot", false);
      trackedClicks = count ?? 0;
    }

    let m: PostMetrics | null = null;
    let source = "redirect_only";
    const { token, igBusinessId } = await brandConn(post.brand_id);

    if (post.platform === "facebook" && token && post.platform_post_id) {
      m = await getFacebookPostMetrics(post.platform_post_id, token);
      source = "meta_graph";
    } else if (
      post.platform === "instagram" &&
      token &&
      igBusinessId &&
      post.platform_post_id &&
      /^\d+$/.test(post.platform_post_id)
    ) {
      m = await getInstagramMediaMetrics(post.platform_post_id, token);
      source = "meta_graph";
    }

    if (source === "meta_graph") withNative++;

    let v: VideoMetrics | null = null;
    if ((post.platform === "tiktok" || post.platform === "youtube") && post.platform_post_id) {
      v = toVideoMetrics(video.items.get(post.platform_post_id), post.platform, post.posted_at);
      if (v) {
        source = "socialapi";
        videoWithMetrics++;
      } else {
        videoNoData.push(`${post.platform}:${post.platform_post_id}`);
      }
    }

    const eng =
      v
        ? v.engagementRate
        : m && m.reach && m.reach > 0
        ? ((m.likes ?? 0) + (m.comments ?? 0) + (m.shares ?? 0) + (m.saves ?? 0)) / m.reach
        : null;

    const row = {
      social_content_id: post.id,
      captured_on: today,
      source,
      impressions: m?.impressions ?? null,
      reach: m?.reach ?? null,
      likes: v ? v.likes : (m?.likes ?? null),
      comments: v ? v.comments : (m?.comments ?? null),
      shares: v ? v.shares : (m?.shares ?? null),
      saves: v ? null : (m?.saves ?? null),
      video_views: v ? v.videoViews : (m?.videoViews ?? null),
      link_clicks: m?.linkClicks ?? null,
      tracked_clicks: trackedClicks,
      engagement_rate: eng,
      raw: m?.raw ?? {},
      updated_at: new Date().toISOString(),
    };

    const { error } = await service
      .from("social_content_metrics")
      .upsert(row, { onConflict: "social_content_id,captured_on" });
    if (error) {
      console.error(`[social-metrics] upsert ${post.id}:`, error.message);
    } else {
      updated++;
    }
  }

  if (videoNoData.length || video.errors.length) {
    console.warn(`[social-metrics] SocialAPI video metrics: ${videoWithMetrics}/${videoPosts.length} posts had data; no data for ${videoNoData.join(", ") || "none"}; errors: ${video.errors.join(" | ") || "none"}`);
  }
  return NextResponse.json({
    processed: posts.length,
    updated,
    withNative,
    followerPages,
    video: { asked: videoPosts.length, withMetrics: videoWithMetrics, noData: videoNoData.length, errors: video.errors },
  });
}
