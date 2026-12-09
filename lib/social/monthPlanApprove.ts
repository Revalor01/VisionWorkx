import type { createServiceClient } from "@/lib/supabase";
import type { SocialContent } from "@/lib/database.types";
import { containsBannedWords } from "@/lib/social/riskEvaluator";

// Releasing (and pulling back) a monthly plan's drafts. The owner presses Approve all after previewing the
// month; this moves each draft toward publishing the same way the rest of Social does:
//   - a post that can go out as it is becomes "scheduled" (social-publish sends scheduled posts when due);
//   - an Instagram post with no picture yet becomes "approved" with auto_image on — the image cron makes the
//     picture, then schedules it, so it never goes out without one.
// Anything the gates don't like is held back, left as a draft with the reason, for the owner to review.
// Nothing is ever deleted, and pulling back only moves unposted posts back to draft.

type Service = ReturnType<typeof createServiceClient>;

/** A post must be at least this far ahead to be released (the publish cron runs every 10 minutes). */
export const MIN_LEAD_MINUTES = 30;

export type ReleaseAction = { action: "schedule" } | { action: "image_then_schedule" } | { action: "hold"; reason: string };

type PostFields = Pick<SocialContent, "platform" | "caption" | "risk_level" | "scheduled_at" | "video_asset_id" | "image_path">;

/**
 * What to do with one draft. `readyVideoIds` = approved, finished videos; `bannedWords` = the brand's list.
 * High-risk posts and banned words are held; so is anything that can't publish yet. Pure.
 */
export function classifyForRelease(post: PostFields, ctx: { now: Date; readyVideoIds: Set<string>; bannedWords: string[] }): ReleaseAction {
  if (!post.scheduled_at || new Date(post.scheduled_at).getTime() < ctx.now.getTime() + MIN_LEAD_MINUTES * 60_000) {
    return { action: "hold", reason: "Its time has passed or is too close — move it to a later day." };
  }
  if (post.risk_level === "high") return { action: "hold", reason: "Rated high risk — read it before it goes out." };
  const banned = containsBannedWords(post.caption, ctx.bannedWords);
  if (banned.length > 0) return { action: "hold", reason: `Contains banned words: ${banned.join(", ")}.` };
  if (post.video_asset_id && !ctx.readyVideoIds.has(post.video_asset_id)) return { action: "hold", reason: "Its video isn't approved and finished." };
  if ((post.platform === "tiktok" || post.platform === "youtube") && !post.video_asset_id) return { action: "hold", reason: `${post.platform === "tiktok" ? "TikTok" : "YouTube"} needs a video.` };
  if (post.platform === "instagram" && !post.video_asset_id && !post.image_path) return { action: "image_then_schedule" };
  return { action: "schedule" };
}

export interface ReleaseResult {
  scheduled: number;
  waitingForImage: number;
  held: { id: string; reason: string }[];
}

export async function releasePlan(service: Service, planId: string, now: Date = new Date()): Promise<ReleaseResult> {
  const { data: plan } = await service.from("social_month_plans").select("brand_id").eq("id", planId).maybeSingle();
  if (!plan) throw new Error("Plan not found");
  const { data: brand } = await service.from("social_brands").select("banned_words").eq("id", plan.brand_id).maybeSingle();

  const { data: drafts } = await service.from("social_content").select("*").eq("month_plan_id", planId).eq("status", "draft");
  const videoIds = [...new Set((drafts ?? []).map((d) => d.video_asset_id).filter((x): x is string => !!x))];
  const { data: videos } = videoIds.length
    ? await service.from("social_video_assets").select("id, status, approved_at").in("id", videoIds)
    : { data: [] as { id: string; status: string; approved_at: string | null }[] };
  const readyVideoIds = new Set((videos ?? []).filter((v) => v.approved_at && (v.status === "ready" || v.status === "posted")).map((v) => v.id));

  const schedule: string[] = [];
  const image: string[] = [];
  const held: ReleaseResult["held"] = [];
  for (const d of drafts ?? []) {
    const verdict = classifyForRelease(d, { now, readyVideoIds, bannedWords: brand?.banned_words ?? [] });
    if (verdict.action === "schedule") schedule.push(d.id);
    else if (verdict.action === "image_then_schedule") image.push(d.id);
    else held.push({ id: d.id, reason: verdict.reason });
  }

  const stamp = new Date().toISOString();
  // The status filter makes each update a no-op for a post that changed under us (e.g. already released).
  if (schedule.length) await service.from("social_content").update({ status: "scheduled", updated_at: stamp }).in("id", schedule).eq("status", "draft");
  if (image.length) await service.from("social_content").update({ status: "approved", auto_image: true, updated_at: stamp }).in("id", image).eq("status", "draft");

  const { count: remaining } = await service.from("social_content").select("id", { count: "exact", head: true }).eq("month_plan_id", planId).eq("status", "draft");
  await service.from("social_month_plans").update({ status: (remaining ?? 0) === 0 ? "approved" : "built", updated_at: stamp }).eq("id", planId);

  return { scheduled: schedule.length, waitingForImage: image.length, held };
}

/** Puts every unposted post of the plan back to draft (no longer going out). Posted posts are untouched. */
export async function pullBackPlan(service: Service, planId: string): Promise<{ pulledBack: number }> {
  const stamp = new Date().toISOString();
  const { data } = await service
    .from("social_content")
    .update({ status: "draft", auto_image: false, updated_at: stamp })
    .eq("month_plan_id", planId)
    .in("status", ["scheduled", "approved"])
    .select("id");
  await service.from("social_month_plans").update({ status: "built", updated_at: stamp }).eq("id", planId);
  return { pulledBack: data?.length ?? 0 };
}
