import type { createServiceClient } from "@/lib/supabase";
import type { SocialBrand, SocialMonthPlan, SocialPlatform, SocialVideoProduct } from "@/lib/database.types";
import { generateContentCalendar, type GeneratedPost } from "@/lib/social/contentGenerator";
import { connectedPlatforms } from "@/lib/social/connectedPlatforms";
import { isKidsBrand } from "@/lib/social/brandMediaPolicy";
import { renaissanceSlug } from "@/lib/social/campaignCoverage";
import { loadCampaignPosts, loadCampaignWindows, type CampaignPost, type CampaignWindow } from "@/lib/social/campaignPosts";
import { loadFreeOffers } from "@/lib/social/freeOffers";
import { evaluateApproval } from "@/lib/social/riskEvaluator";
import { productOfLink, productPageUrl } from "@/lib/social/weeklyAutopilot";
import { approvedSeries, labelSeriesPost } from "@/lib/social/videoSeries";
import { fallbackVideos, hiddenApproved, orderVideos, usageByVideo } from "@/lib/social/videoUsage";
import { PRODUCT_KNOWLEDGE } from "@/lib/social/productKnowledge";
import {
  PLANNER_BRAND_NAME,
  buildSlots,
  isKidsProduct,
  isPlannerProduct,
  KIDS_PRODUCTS,
  monthWeeks,
  normalizeConfig,
  PLANNER_PRODUCTS,
  type CampaignContext,
  type PlanConfig,
  type PlanSlot,
} from "@/lib/social/monthPlan";

type Service = ReturnType<typeof createServiceClient>;

export interface EligibleVideo {
  id: string;
  product: SocialVideoProduct | null;
  notes: string | null;
  rawName: string;
  createdAt: string;
  /** Part 1 of an approved 2-part series: one pick that fills two days. */
  series: boolean;
  /** Latest time it goes/went out in a scheduled, approved or posted post; null = never used. */
  lastUsedAt: string | null;
  /** How many such posts use it. */
  uses: number;
}

export interface PlannerContext {
  brand: SocialBrand;
  connected: SocialPlatform[];
  /** Approved, finished, non-kids videos of the planner brand. */
  videos: EligibleVideo[];
  /** Part 1's id → Part 2's id, for the approved series among `videos`. */
  part2ById: Record<string, string>;
  /** Approved videos the picker can't offer, and why (other brand, Kids, not Ready, incomplete series). */
  hiddenVideos: { name: string; reason: string }[];
  /** Live or upcoming Renaissance campaigns with Social included, per planner product. */
  windows: CampaignWindow[];
}

/** Everything the planner may use right now. Null when the Revalor LLC brand row is missing. */
export async function loadPlannerContext(service: Service): Promise<PlannerContext | null> {
  const { data: brand } = await service.from("social_brands").select("*").eq("name", PLANNER_BRAND_NAME).maybeSingle();
  if (!brand) return null;

  const connected = await connectedPlatforms(service, brand);

  // Approved videos from every brand except Revalor Kids (and no Kids product from any brand): the owner's rule.
  // Publishing reads a video by its id, so a video made under another brand posts fine through Revalor LLC.
  const { data: allBrands } = await service.from("social_brands").select("id, name");
  const kidsBrandIds = new Set((allBrands ?? []).filter((b) => isKidsBrand(b.name)).map((b) => b.id));
  const { data: assets } = await service
    .from("social_video_assets")
    .select("id, brand_id, studio_product, notes, raw_path, created_at, status, approved_at, series_id, series_part")
    .not("approved_at", "is", null)
    .in("status", ["ready", "posted"])
    .order("created_at", { ascending: false });
  const approved = (assets ?? []).filter((a) => !kidsBrandIds.has(a.brand_id) && !isKidsProduct(a.studio_product));
  // A series is offered as one pick (its Part 1) and only when both parts are approved and finished;
  // a lone part, or Part 2 on its own, is never offered.
  const part2ById = approvedSeries(approved);
  const part2Ids = new Set(Object.values(part2ById));
  const shown = approved.filter((a) => !a.series_id || a.id in part2ById).filter((a) => !part2Ids.has(a.id));

  // How each video has been used: posts that are scheduled, approved or posted carry it. A video rests for
  // 30 days after its latest use before the plan fills a slot with it on its own (lib/social/videoUsage).
  const shownIds = shown.flatMap((a) => (a.id in part2ById ? [a.id, part2ById[a.id]] : [a.id]));
  const { data: usedIn } = shownIds.length
    ? await service.from("social_content").select("video_asset_id, scheduled_at, posted_at").in("video_asset_id", shownIds).in("status", ["scheduled", "approved", "posted"])
    : { data: [] as { video_asset_id: string | null; scheduled_at: string | null; posted_at: string | null }[] };
  const usage = usageByVideo(
    (usedIn ?? []).flatMap((u) => (u.video_asset_id && (u.posted_at ?? u.scheduled_at) ? [{ videoId: u.video_asset_id, at: (u.posted_at ?? u.scheduled_at) as string }] : [])),
    part2ById,
  );
  const videos: EligibleVideo[] = orderVideos(
    shown.map((a) => ({
      id: a.id,
      product: a.studio_product,
      notes: a.notes,
      rawName: a.raw_path.split("/").pop() ?? a.raw_path,
      createdAt: a.created_at,
      series: a.id in part2ById,
      lastUsedAt: usage[a.id]?.lastUsedAt ?? null,
      uses: usage[a.id]?.uses ?? 0,
    })),
  );

  // "I approved 7 and see 4": every approved video of any brand, with the reason it isn't offered.
  const { data: allApproved } = await service.from("social_video_assets").select("id, brand_id, status, studio_product, series_id, raw_path").not("approved_at", "is", null);
  const hiddenVideos = hiddenApproved(allApproved ?? [], {
    kidsBrandIds,
    brandNames: Object.fromEntries((allBrands ?? []).map((b) => [b.id, b.name])),
    shownIds: new Set(shown.map((a) => a.id)),
    part2Ids,
    kids: KIDS_PRODUCTS,
  });

  // If campaigns can't be read this throws, so the plan never runs blind and doubles up on a campaign.
  const windows = await loadCampaignWindows(service);

  return { brand, connected, videos, part2ById, hiddenVideos, windows };
}

export function normalizeForContext(raw: unknown, ctx: PlannerContext) {
  return normalizeConfig(raw, { connectedPlatforms: ctx.connected, eligibleVideoIds: ctx.videos.map((v) => v.id) });
}

export function videoProducts(ctx: PlannerContext): Record<string, SocialVideoProduct | null> {
  return Object.fromEntries(ctx.videos.map((v) => [v.id, v.product && isPlannerProduct(v.product) ? v.product : null]));
}

/** Campaign windows and the posts campaigns already scheduled in a month, for placing the plan around them. */
export async function loadCampaignContext(service: Service, ctx: PlannerContext, month: string): Promise<{ context: CampaignContext; posts: CampaignPost[] }> {
  const [y, m] = month.split("-").map(Number);
  const from = new Date(Date.UTC(y, m - 1, 1)).toISOString();
  const to = new Date(Date.UTC(y, m, 1)).toISOString();
  const posts = await loadCampaignPosts(service, from, to);
  return { context: { windows: ctx.windows, posts: posts.map((p) => ({ at: p.at, platform: p.platform })) }, posts };
}

export interface DraftPost {
  id: string;
  planId: string;
  at: string;
  platform: SocialPlatform;
  product: string | null;
  status: string;
  hook: string | null;
  caption: string;
  videoAssetId: string | null;
}

/** Everything the Plan tab's month preview needs beyond the planner context: campaign posts and written drafts. */
export async function loadPlannerPreview(service: Service, brandId: string, months: string[]): Promise<{ campaignPosts: CampaignPost[]; drafts: DraftPost[] }> {
  const first = months[0];
  const last = months[months.length - 1];
  const [fy, fm] = first.split("-").map(Number);
  const [ly, lm] = last.split("-").map(Number);
  const from = new Date(Date.UTC(fy, fm - 1, 1)).toISOString();
  const to = new Date(Date.UTC(ly, lm, 1)).toISOString();

  const campaignPosts = (await loadCampaignPosts(service, from, to)).map((p) => ({ ...p, caption: p.caption.slice(0, 140) }));
  const { data } = await service
    .from("social_content")
    .select("id, month_plan_id, scheduled_at, platform, link_url, status, hook, caption, video_asset_id")
    .eq("brand_id", brandId)
    .not("month_plan_id", "is", null)
    .gte("scheduled_at", from)
    .lt("scheduled_at", to);
  const drafts: DraftPost[] = (data ?? []).map((d) => ({
    id: d.id,
    planId: d.month_plan_id as string,
    at: d.scheduled_at as string,
    platform: d.platform,
    product: productOfLink(d.link_url, PLANNER_PRODUCTS),
    status: d.status,
    hook: d.hook,
    caption: d.caption.slice(0, 140),
    videoAssetId: d.video_asset_id,
  }));
  return { campaignPosts, drafts };
}

export interface WeekResult {
  week: number;
  created: number;
  /** Posts the risk check rejected (banned words) — not saved. */
  rejected: number;
  /** Post slots the writer didn't return a post for. */
  missing: number;
  /** Video slots with no approved video to place. */
  videosMissing: number;
  skipped?: string;
  errors: string[];
}

/**
 * Writes one week of the plan as scheduled DRAFTS (nothing publishes until the month is approved).
 * Never deletes: a week that already has posts from this plan is left alone.
 */
export async function buildPlanWeek(service: Service, plan: SocialMonthPlan, week: number, now: Date = new Date()): Promise<WeekResult> {
  const result: WeekResult = { week, created: 0, rejected: 0, missing: 0, videosMissing: 0, errors: [] };

  const ctx = await loadPlannerContext(service);
  if (!ctx || ctx.brand.id !== plan.brand_id) return { ...result, skipped: "This plan isn't for the Revalor LLC brand." };

  const { config } = normalizeForContext(plan.config, ctx);
  const weeks = monthWeeks(plan.month);
  const block = weeks[week];
  if (!block) return { ...result, skipped: "That week isn't in this month." };

  const { context: campaign } = await loadCampaignContext(service, ctx, plan.month);
  const slots = buildSlots(config, plan.month, videoProducts(ctx), now, campaign, ctx.part2ById, fallbackVideos(ctx.videos, config.videoAssetIds)).filter((s) => s.week === week);
  if (slots.length === 0) return { ...result, skipped: "No days left in this week." };

  const from = block.start.toISOString();
  const to = new Date(block.start.getTime() + block.days * 86_400_000).toISOString();
  const { count: already } = await service
    .from("social_content")
    .select("id", { count: "exact", head: true })
    .eq("month_plan_id", plan.id)
    .gte("scheduled_at", from)
    .lt("scheduled_at", to);
  if ((already ?? 0) > 0) return { ...result, skipped: "This week already has posts from this plan. Remove its drafts in the Content tab first to write it again." };

  // Copies of a video on its other platforms reuse the first platform's writing, so they aren't written separately.
  const mirrors = slots.filter((s) => s.alsoOn);
  const writable = slots.filter((s) => !s.alsoOn && (s.kind === "post" || s.videoAssetId));
  result.videosMissing = slots.filter((s) => s.kind === "video" && !s.videoAssetId).length;

  const freeOffers = await loadFreeOffers();
  const theme = config.weekThemes[String(week)];

  // One writing call per product, in parallel — each post is about exactly one product.
  const byProduct = new Map<SocialVideoProduct, PlanSlot[]>();
  for (const s of writable) byProduct.set(s.product, [...(byProduct.get(s.product) ?? []), s]);

  const written = await Promise.allSettled(
    [...byProduct.entries()].map(async ([product, group]) => {
      const company = product === "revalor";
      const offerKeys = company ? config.products : [product];
      const posts = await generateContentCalendar({
        brandName: ctx.brand.name,
        voiceNotes: ctx.brand.voice_notes,
        platforms: [...new Set(group.map((g) => g.platform))],
        postCount: group.length,
        topics: theme ? [theme] : undefined,
        focusProduct: company ? undefined : PRODUCT_KNOWLEDGE[product]?.name ?? product,
        factsFor: company ? config.products : [product],
        avoidProducts: config.includeCampaignProducts ? undefined : campaignProductNames(ctx.windows, product),
        freeOffers: offerKeys.map((p) => freeOffers[renaissanceSlug(p)]).filter((o): o is { name: string; offer: string } => !!o),
      });
      return { product, group, posts };
    }),
  );

  const rows: {
    brand_id: string;
    platform: SocialPlatform;
    hook: string;
    caption: string;
    hashtags: string[];
    risk_level: GeneratedPost["riskLevel"];
    generated_by: "autonomous";
    status: "draft";
    scheduled_at: string;
    link_url: string | null;
    video_asset_id: string | null;
    month_plan_id: string;
    auto_image: boolean;
  }[] = [];

  for (const w of written) {
    if (w.status === "rejected") {
      result.errors.push(w.reason instanceof Error ? w.reason.message : String(w.reason));
      continue;
    }
    const { product, group, posts } = w.value;
    const unused = [...posts];
    for (const slot of group) {
      let i = unused.findIndex((p) => p.platform === slot.platform);
      // Wrong platform back from the writer: take any leftover post — the caption works on either text platform.
      if (i < 0 && slot.kind === "post" && TEXT_OK(slot.platform)) i = unused.findIndex((p) => TEXT_OK(p.platform));
      if (i < 0) {
        result.missing++;
        continue;
      }
      const [post] = unused.splice(i, 1);
      const verdict = evaluateApproval({
        copy: post.caption,
        riskLevel: post.riskLevel,
        bannedWords: ctx.brand.banned_words,
        autonomyMode: ctx.brand.autonomy_mode as "manual" | "semi_autonomous" | "fully_autonomous",
        audience: "business",
      });
      if (verdict.status === "reject") {
        result.rejected++;
        continue;
      }
      const text = slot.part ? labelSeriesPost(post, slot.part) : { hook: post.hook, caption: post.caption };
      rows.push({
        brand_id: ctx.brand.id,
        platform: slot.platform,
        hook: text.hook,
        caption: text.caption,
        hashtags: post.hashtags,
        risk_level: post.riskLevel,
        generated_by: "autonomous",
        status: "draft",
        scheduled_at: slot.at,
        link_url: product === "revalor" ? null : productPageUrl(ctx.brand.website_url, product),
        video_asset_id: slot.kind === "video" ? slot.videoAssetId : null,
        month_plan_id: plan.id,
        auto_image: false,
      });
      // The same video, same words, same minute on its other platforms (Instagram, TikTok).
      for (const m of mirrors.filter((m) => m.at === slot.at && m.videoAssetId === slot.videoAssetId && m.part === slot.part)) {
        rows.push({ ...rows[rows.length - 1], platform: m.platform });
      }
    }
  }

  if (rows.length > 0) {
    const { error } = await service.from("social_content").insert(rows);
    if (error) {
      result.errors.push(error.message);
      return result;
    }
    result.created = rows.length;
  }

  await service.from("social_month_plans").update({ status: "built", updated_at: new Date().toISOString() }).eq("id", plan.id);
  return result;
}

/** Display names of products a campaign is promoting (told to the writer to avoid), other than the one being written. */
function campaignProductNames(windows: CampaignWindow[], writing: SocialVideoProduct): string[] {
  return [...new Set(windows.map((w) => w.product))].filter((p) => p !== writing).map((p) => PRODUCT_KNOWLEDGE[p]?.name ?? p);
}

const TEXT_OK = (p: SocialPlatform) => p === "facebook" || p === "instagram";

export type { PlanConfig };
