import type { createServiceClient } from "@/lib/supabase";
import type { SocialPlatform, SocialVideoProduct } from "@/lib/database.types";
import { isPlannerProduct } from "@/lib/social/monthPlan";

// Renaissance campaign work, read-only, for the monthly planner and the calendars.
// revalor-admin owns these tables (renaissance_mandates, renaissance_campaigns, renaissance_assets);
// Social only reads them, with the service role, and never changes them.

type Service = ReturnType<typeof createServiceClient>;

/** Renaissance catalog slug → Social product key (the only one that differs is consulting). */
const FROM_RENAISSANCE: Record<string, string> = { consulting: "revalor_consulting", "revalor-hub": "revalor_hub" };
const socialProduct = (slug: string): string => FROM_RENAISSANCE[slug] ?? slug;

/** A stretch of days in which a live campaign promotes one of the planner's products. */
export interface CampaignWindow {
  product: SocialVideoProduct;
  title: string;
  /** ISO, or null = already running with no start recorded. */
  startsAt: string | null;
  endsAt: string | null;
}

export interface CampaignPost {
  /** The social_content row Renaissance created. */
  id: string;
  campaignId: string;
  campaignName: string;
  product: string | null;
  platform: SocialPlatform;
  at: string;
  status: string;
  hook: string | null;
  caption: string;
}

export type MandateRow = { title?: string | null; status: string; starts_at: string | null; ends_at: string | null; limits: { social?: unknown } | null; product_slugs: string[] | null };

/** Live (or upcoming) campaign windows with Social included, one per planner product. Pure. */
export function windowsFromMandates(mandates: MandateRow[], now: Date): CampaignWindow[] {
  const out: CampaignWindow[] = [];
  for (const m of mandates) {
    if (m.status !== "active" || !m.limits?.social) continue;
    if (m.ends_at && new Date(m.ends_at).getTime() <= now.getTime()) continue;
    for (const slug of m.product_slugs ?? []) {
      const product = socialProduct(slug);
      if (isPlannerProduct(product)) out.push({ product, title: m.title ?? "Campaign", startsAt: m.starts_at, endsAt: m.ends_at });
    }
  }
  return out;
}

/** Is a campaign promoting `product` at time `at`? Pure. */
export function productBlocked(windows: CampaignWindow[], product: string, at: Date): boolean {
  return windows.some(
    (w) =>
      w.product === product &&
      (!w.startsAt || new Date(w.startsAt).getTime() <= at.getTime()) &&
      (!w.endsAt || new Date(w.endsAt).getTime() > at.getTime()),
  );
}

export async function loadCampaignWindows(service: Service, now = new Date()): Promise<CampaignWindow[]> {
  const { data, error } = await service
    .from("renaissance_mandates" as never)
    .select("title, status, starts_at, ends_at, limits, product_slugs")
    .eq("status", "active") as unknown as { data: MandateRow[] | null; error: { message: string } | null };
  if (error) throw new Error(`Couldn't read Renaissance campaigns: ${error.message}`);
  return windowsFromMandates(data ?? [], now);
}

/** Posts Renaissance campaigns have scheduled in Social between two times (inclusive start, exclusive end). */
export async function loadCampaignPosts(service: Service, fromISO: string, toISO: string): Promise<CampaignPost[]> {
  const { data: assets, error } = await service
    .from("renaissance_assets" as never)
    .select("campaign_id, handoff_id")
    .eq("handoff_table", "social_content")
    .not("handoff_id", "is", null) as unknown as { data: { campaign_id: string; handoff_id: string }[] | null; error: { message: string } | null };
  if (error) throw new Error(`Couldn't read Renaissance posts: ${error.message}`);
  if (!assets?.length) return [];

  const campaignByPost = new Map(assets.map((a) => [a.handoff_id, a.campaign_id]));
  const { data: posts } = await service
    .from("social_content")
    .select("id, platform, status, scheduled_at, hook, caption")
    .in("id", [...campaignByPost.keys()])
    .gte("scheduled_at", fromISO)
    .lt("scheduled_at", toISO);
  if (!posts?.length) return [];

  const campaignIds = [...new Set(posts.map((p) => campaignByPost.get(p.id)).filter((x): x is string => !!x))];
  const { data: campaigns } = (await service.from("renaissance_campaigns" as never).select("id, name, product").in("id", campaignIds)) as unknown as {
    data: { id: string; name: string; product: string | null }[] | null;
  };
  const byId = new Map((campaigns ?? []).map((c) => [c.id, c]));

  return posts
    .filter((p) => p.scheduled_at && p.status !== "failed")
    .map((p) => {
      const c = byId.get(campaignByPost.get(p.id) ?? "");
      return {
        id: p.id,
        campaignId: c?.id ?? "",
        campaignName: c?.name ?? "Campaign",
        product: c?.product ? socialProduct(c.product) : null,
        platform: p.platform,
        at: p.scheduled_at as string,
        status: p.status,
        hook: p.hook,
        caption: p.caption,
      };
    });
}
