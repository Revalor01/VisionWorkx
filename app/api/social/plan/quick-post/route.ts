import { NextRequest, NextResponse } from "next/server";
import { createServerClient, createServiceClient } from "@/lib/supabase";
import { isAdmin } from "@/lib/social/authGuard";
import type { SocialPlatform, SocialVideoProduct } from "@/lib/database.types";
import { generateContentCalendar } from "@/lib/social/contentGenerator";
import { loadFreeOffers } from "@/lib/social/freeOffers";
import { renaissanceSlug } from "@/lib/social/campaignCoverage";
import { evaluateApproval } from "@/lib/social/riskEvaluator";
import { productPageUrl } from "@/lib/social/weeklyAutopilot";
import { labelSeriesPost } from "@/lib/social/videoSeries";
import { PRODUCT_KNOWLEDGE } from "@/lib/social/productKnowledge";
import { PLANNER_PRODUCTS, isPlannerProduct } from "@/lib/social/monthPlan";
import { loadPlannerContext } from "@/lib/social/monthPlanBuild";
import { publishPost } from "@/lib/social/publishPost";
import { parseWhen, pickQuickVideo, quickPostPlatforms } from "@/lib/social/quickPost";

export const runtime = "nodejs";
export const maxDuration = 300;

// Plan tab "Quick post": the owner picks a product; this picks an approved
// video for it, writes one caption, and creates a post per connected platform
// (Facebook, Instagram, TikTok, YouTube) with the same video at the same time.
// Every post is a normal social_content row, so it shows on the Calendar and in
// Content straight away. "Now" publishes them immediately; a later time leaves
// them scheduled for the 10-minute cron. A 2-part series also schedules Part 2
// for the next day. Owner only: this publishes.
export async function POST(req: NextRequest) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!isAdmin(user)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { product?: string; when?: string; videoAssetId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const product = body.product ?? "";
  if (product !== "revalor" && !isPlannerProduct(product as SocialVideoProduct)) return NextResponse.json({ error: "Pick a product." }, { status: 400 });
  const when = parseWhen(body.when);
  if (!when) return NextResponse.json({ error: "Pick \"now\" or a time within the next 90 days." }, { status: 400 });

  const service = createServiceClient();
  let ctx;
  try {
    ctx = await loadPlannerContext(service);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 503 });
  }
  if (!ctx) return NextResponse.json({ error: "The Revalor LLC brand wasn't found." }, { status: 404 });

  const pick = pickQuickVideo(ctx.videos, product, body.videoAssetId);
  if (!pick) return NextResponse.json({ error: "There's no approved video for that product. Approve one in the Video tab first." }, { status: 400 });
  const { send, skipped } = quickPostPlatforms(ctx.connected);
  if (send.length === 0) return NextResponse.json({ error: "None of Facebook, Instagram, TikTok or YouTube is connected." }, { status: 400 });

  // One caption for the video, written about exactly this product.
  const company = product === "revalor";
  const freeOffers = await loadFreeOffers();
  let written;
  try {
    written = await generateContentCalendar({
      brandName: ctx.brand.name,
      voiceNotes: ctx.brand.voice_notes,
      platforms: ["facebook"],
      postCount: 1,
      focusProduct: company ? undefined : PRODUCT_KNOWLEDGE[product as SocialVideoProduct]?.name ?? product,
      factsFor: company ? PLANNER_PRODUCTS : [product as SocialVideoProduct],
      freeOffers: (company ? PLANNER_PRODUCTS : [product]).map((p) => freeOffers[renaissanceSlug(p)]).filter((o): o is { name: string; offer: string } => !!o),
    });
  } catch (err) {
    return NextResponse.json({ error: `Couldn't write the post: ${(err as Error).message}` }, { status: 502 });
  }
  const post = written[0];
  if (!post) return NextResponse.json({ error: "The writer didn't return a post. Try again." }, { status: 502 });
  const verdict = evaluateApproval({
    copy: post.caption,
    riskLevel: post.riskLevel,
    bannedWords: ctx.brand.banned_words,
    autonomyMode: ctx.brand.autonomy_mode as "manual" | "semi_autonomous" | "fully_autonomous",
    audience: "business",
  });
  if (verdict.status === "reject") return NextResponse.json({ error: "The written post failed the banned-word check. Try again." }, { status: 422 });

  const part2Id = ctx.part2ById[pick.video.id];
  const link = company ? null : productPageUrl(ctx.brand.website_url, product as SocialVideoProduct);
  const row = (platform: SocialPlatform, videoId: string, at: Date, text: { hook: string; caption: string }, status: "draft" | "scheduled") => ({
    brand_id: ctx.brand.id,
    platform,
    hook: text.hook,
    caption: text.caption,
    hashtags: post.hashtags,
    risk_level: post.riskLevel,
    generated_by: "manual" as const,
    status,
    scheduled_at: at.toISOString(),
    link_url: link,
    video_asset_id: videoId,
    auto_image: false,
  });
  const text1 = part2Id ? labelSeriesPost(post, 1) : { hook: post.hook, caption: post.caption };

  // "Now" rows start as drafts so the cron can't also pick them up while they publish here.
  const { data: part1, error: insertError } = await service
    .from("social_content")
    .insert(send.map((p) => row(p, pick.video.id, when.at, text1, when.immediate ? "draft" : "scheduled")))
    .select("*");
  if (insertError || !part1) return NextResponse.json({ error: insertError?.message ?? "Couldn't create the posts." }, { status: 500 });

  let part2Scheduled = false;
  if (part2Id) {
    const next = new Date(when.at.getTime() + 86_400_000);
    const text2 = labelSeriesPost(post, 2);
    const { error: p2Error } = await service.from("social_content").insert(send.map((p) => row(p, part2Id, next, text2, "scheduled")));
    part2Scheduled = !p2Error;
  }

  const results: { platform: SocialPlatform; status: "posted" | "scheduled" | "failed"; error?: string }[] = [];
  if (when.immediate) {
    const settled = await Promise.all(part1.map(async (p) => ({ platform: p.platform, ...(await publishPost(service, p)) })));
    for (const r of settled) results.push({ platform: r.platform, status: r.ok ? "posted" : "failed", error: r.error });
  } else {
    for (const p of part1) results.push({ platform: p.platform, status: "scheduled" });
  }

  return NextResponse.json({
    video: { id: pick.video.id, name: ctx.videos.find((v) => v.id === pick.video.id)?.rawName ?? "" },
    reason: pick.reason,
    at: when.at.toISOString(),
    immediate: when.immediate,
    part2Scheduled,
    skipped,
    results,
  });
}
