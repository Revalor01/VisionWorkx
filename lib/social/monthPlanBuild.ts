import type { createServiceClient } from "@/lib/supabase";
import type { SocialBrand, SocialMonthPlan, SocialPlatform, SocialVideoProduct } from "@/lib/database.types";
import { generateContentCalendar, type GeneratedPost } from "@/lib/social/contentGenerator";
import { connectedPlatforms } from "@/lib/social/connectedPlatforms";
import { loadCampaignCoverage, renaissanceSlug } from "@/lib/social/campaignCoverage";
import { loadFreeOffers } from "@/lib/social/freeOffers";
import { evaluateApproval } from "@/lib/social/riskEvaluator";
import { productPageUrl } from "@/lib/social/weeklyAutopilot";
import { PRODUCT_KNOWLEDGE } from "@/lib/social/productKnowledge";
import {
  PLANNER_BRAND_NAME,
  buildSlots,
  isKidsProduct,
  isPlannerProduct,
  monthWeeks,
  normalizeConfig,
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
}

export interface PlannerContext {
  brand: SocialBrand;
  connected: SocialPlatform[];
  /** Approved, finished, non-kids videos of the planner brand. */
  videos: EligibleVideo[];
  /** Planner products a live Renaissance campaign is promoting right now (the plan stands down for them). */
  covered: SocialVideoProduct[];
  coveredNames: string[];
}

/** Everything the planner may use right now. Null when the Revalor LLC brand row is missing. */
export async function loadPlannerContext(service: Service): Promise<PlannerContext | null> {
  const { data: brand } = await service.from("social_brands").select("*").eq("name", PLANNER_BRAND_NAME).maybeSingle();
  if (!brand) return null;

  const connected = await connectedPlatforms(service, brand);

  const { data: assets } = await service
    .from("social_video_assets")
    .select("id, studio_product, notes, raw_path, created_at, status, approved_at")
    .eq("brand_id", brand.id)
    .not("approved_at", "is", null)
    .in("status", ["ready", "posted"])
    .order("created_at", { ascending: false });
  const videos: EligibleVideo[] = (assets ?? [])
    .filter((a) => !isKidsProduct(a.studio_product))
    .map((a) => ({ id: a.id, product: a.studio_product, notes: a.notes, rawName: a.raw_path.split("/").pop() ?? a.raw_path, createdAt: a.created_at }));

  let coveredSlugs = new Set<string>();
  let coveredNames: string[] = [];
  try {
    const cov = await loadCampaignCoverage(service);
    coveredSlugs = cov.covered;
    coveredNames = cov.names;
  } catch {
    // Can't tell what a campaign covers → the build step refuses to run rather than double up (see buildPlanWeek).
    throw new Error("Couldn't read Renaissance campaigns, so the planner can't tell which products are already covered. Try again in a minute.");
  }
  const covered = (["visionworkx", "proactive", "revalor_consulting", "sanctum"] as SocialVideoProduct[]).filter((p) => coveredSlugs.has(renaissanceSlug(p)));

  return { brand, connected, videos, covered, coveredNames };
}

export function normalizeForContext(raw: unknown, ctx: PlannerContext) {
  return normalizeConfig(raw, { connectedPlatforms: ctx.connected, eligibleVideoIds: ctx.videos.map((v) => v.id), coveredProducts: ctx.covered });
}

export function videoProducts(ctx: PlannerContext): Record<string, SocialVideoProduct | null> {
  return Object.fromEntries(ctx.videos.map((v) => [v.id, v.product && isPlannerProduct(v.product) ? v.product : null]));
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

  const slots = buildSlots(config, plan.month, videoProducts(ctx), now).filter((s) => s.week === week);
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

  const writable = slots.filter((s) => s.kind === "post" || s.videoAssetId);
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
        avoidProducts: ctx.coveredNames,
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
      rows.push({
        brand_id: ctx.brand.id,
        platform: slot.platform,
        hook: post.hook,
        caption: post.caption,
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

const TEXT_OK = (p: SocialPlatform) => p === "facebook" || p === "instagram";

export type { PlanConfig };
