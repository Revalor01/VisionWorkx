import { createServiceClient } from "@/lib/supabase";
import { publishFacebookPost, publishFacebookPhotoPost, publishFacebookVideoPost } from "@/lib/social/meta";
import { publishInstagramPost, publishTikTokPost, publishYouTubePost, uploadMediaForTikTok } from "@/lib/social/socialApi";
import { resolveTikTokAccountId } from "@/lib/social/connectedPlatforms";
import { getOrCreateShortLink, withUtm } from "@/lib/social/shortLinks";
import type { SocialContent, SocialPlatform } from "@/lib/database.types";
import { raiseAutonomyFlag } from "@/lib/social/autonomyFlags";
import { isKidsBrand, kidsMediaProblem } from "@/lib/social/brandMediaPolicy";
import { checkChildSafety } from "@/lib/social/childSafety";
import { captionLinkLine } from "@/lib/social/freeOffers";
import { applyProductRule, placeLink, withOpeningLine } from "@/lib/social/productRule";
import { scheduleRevalorEcho } from "@/lib/social/revalorEcho";

// Shared by the /10min cron (app/api/cron/social-publish) and the manual
// "Post now" button (app/api/social/content/[id]/publish-now) — one place
// for the actual platform-publish logic so the two callers can't drift.

const VIDEO_BUCKET = "social-video-assets";
const IMAGE_BUCKET = "social-content-images";
const SIGNED_URL_TTL_SECONDS = 3600; // long enough for Meta's servers to fetch the media during processing

// Platforms whose branch below requires post.image_path or
// post.video_asset_id to be set — Facebook is the only platform that can
// publish text-only. Image/video generation are both manual per-post
// dashboard actions (generate-image / generate-video), not part of the
// autonomous generate cron, so app/api/cron/social-generate checks this
// list before auto-scheduling a post, instead of letting it fail here.
export const PLATFORMS_REQUIRING_MEDIA: SocialPlatform[] = ["instagram", "tiktok", "youtube"];

// What a Facebook post goes out as: a video when one is linked (Revalor
// Studios episodes, generated videos), else a photo, else text.
export function facebookPostKind(post: Pick<SocialContent, "video_asset_id" | "image_path">): "video" | "photo" | "text" {
  if (post.video_asset_id) return "video";
  if (post.image_path) return "photo";
  return "text";
}

/** Throws (so the post is marked failed and never published) unless it passes the child-safety check. */
async function enforceChildSafety(service: ReturnType<typeof createServiceClient>, post: SocialContent, brandId: string, brandName: string): Promise<void> {
  const block = async (reason: string): Promise<never> => {
    await raiseAutonomyFlag(service, { brandId, brandName, contentId: post.id, kind: "high_risk", detail: `Blocked by the Revalor Kids child-safety check (ages 12 and under) — not published: ${reason}`, pauseBrand: false });
    throw new Error(`Child-safety check: ${reason}`);
  };
  // Hard rule: no picture, no post.
  const noMedia = kidsMediaProblem(post);
  if (noMedia) return block(noMedia);
  // Video can't be reviewed frame by frame, so kids posts never carry one.
  if (post.video_asset_id) return block("kids posts can't carry video.");
  let image: { base64: string; mediaType: string } | null = null;
  if (post.image_path) {
    const { data: file, error } = await service.storage.from(IMAGE_BUCKET).download(post.image_path);
    if (error || !file) return block("its image couldn't be loaded for review.");
    image = { base64: Buffer.from(await file.arrayBuffer()).toString("base64"), mediaType: file.type || "image/png" };
  }
  const text = [post.hook, post.caption, post.hashtags.map((h) => `#${h}`).join(" ")].filter(Boolean).join("\n");
  const verdict = await checkChildSafety({ text, image });
  if (!verdict.safe) return block(verdict.reason);
}

export async function publishPost(
  service: ReturnType<typeof createServiceClient>,
  post: SocialContent
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { data: brand } = await service.from("social_brands").select("*").eq("id", post.brand_id).maybeSingle();
    if (!brand) throw new Error("Brand not found");

    // Revalor Kids child-safety gate — runs on EVERY kids post (autopilot, Renaissance, batch or
    // manual) right before it goes out, and cannot be switched off. Fails closed.
    if (isKidsBrand(brand.name)) await enforceChildSafety(service, post, brand.id, brand.name);

    // HARD RULE: every post names its product up front and links to that product's page
    // (never just the brand). Can't be switched off; a post with no product is blocked.
    const rule = applyProductRule({ link_url: post.link_url, hook: post.hook, caption: post.caption, video: !!post.video_asset_id }, brand.name);
    if (!rule.ok) {
      await raiseAutonomyFlag(service, { brandId: brand.id, brandName: brand.name, contentId: post.id, kind: "high_risk", detail: `Blocked by the product rule — not published: ${rule.reason}`, pauseBrand: false });
      throw new Error(`Product rule: ${rule.reason}`);
    }
    if (rule.link !== post.link_url || rule.caption !== post.caption || rule.hook !== post.hook) {
      await service.from("social_content").update({ link_url: rule.link, caption: rule.caption, hook: rule.hook }).eq("id", post.id);
    }

    // A Facebook text or photo post has no title, so its hook opens the text (a video's hook is its title).
    const caption = post.platform === "facebook" && !post.video_asset_id ? withOpeningLine(rule.caption, rule.hook, rule.product) : rule.caption;
    let captionWithTags = post.hashtags.length > 0
      ? `${caption}\n\n${post.hashtags.map((h) => `#${h}`).join(" ")}`
      : caption;

    // Every post links back to Revalor. Captions that can't hold a clickable link (Instagram,
    // TikTok) get the product page as plain text; Facebook/YouTube get the tracked link below.
    if (post.platform === "instagram" || post.platform === "tiktok") {
      const line = captionLinkLine(rule.link, captionWithTags);
      if (line && captionWithTags.length + line.length + 2 <= 2200) captionWithTags = `${captionWithTags}\n\n${line}`;
    }

    // Clickable-link platforms get a tracked /go/<code> short link
    // instead of the raw URL, so clicks are counted per post and per
    // platform (see lib/social/shortLinks + app/go/[code]). Facebook
    // unfurls it into a preview card; YouTube descriptions are clickable.
    // Instagram/TikTok captions aren't clickable — no link there.
    // A campaign post's own link_url (e.g. the AI quiz with ?src=) wins over
    // the brand website.
    const linkTarget = rule.link;
    if (linkTarget && (post.platform === "facebook" || post.platform === "youtube")) {
      const destination = withUtm(linkTarget, {
        source: post.platform,
        medium: "social",
        campaign: brand.slug ?? undefined,
        content: post.id,
      });
      let link = destination;
      try {
        link = await getOrCreateShortLink(service, {
          socialContentId: post.id,
          brandId: post.brand_id,
          platform: post.platform,
          campaign: brand.slug,
          destinationUrl: destination,
        });
      } catch (err) {
        // Never let click-tracking break a publish — fall back to the
        // UTM-tagged raw URL (e.g. if the migration hasn't run yet).
        console.error(`[publishPost] short link failed for ${post.id}, using raw URL:`, (err as Error).message);
      }
      // A video goes out as a Reel, where only the first lines show — put the link there.
      if (post.video_asset_id) {
        const [first, ...rest] = captionWithTags.split("\n\n");
        captionWithTags = [first, `Try ${rule.name} free: ${link}`, ...rest].join("\n\n");
      } else {
        captionWithTags = placeLink(captionWithTags, link);
      }
    }

    let platformPostId: string;

    if (post.platform === "tiktok") {
      const tiktokAccountId = await resolveTikTokAccountId(service, brand);
      if (!tiktokAccountId) throw new Error("Brand has no connected SocialAPI.ai TikTok account");
      if (!post.video_asset_id) throw new Error("TikTok posts require a linked video asset");

      const { data: asset } = await service
        .from("social_video_assets")
        .select("final_path")
        .eq("id", post.video_asset_id)
        .maybeSingle();
      if (!asset?.final_path) throw new Error("Linked video asset has no final_path");
      const { data: file, error: downloadError } = await service.storage.from(VIDEO_BUCKET).download(asset.final_path);
      if (downloadError || !file) throw new Error("Failed to download video for TikTok publish");

      // TikTok needs the video uploaded through SocialAPI's own media
      // library (source_type "media_id"), not a signed Supabase URL - see
      // uploadMediaForTikTok's comment in socialApi.ts for why.
      const mediaId = await uploadMediaForTikTok({
        bytes: file,
        filename: asset.final_path.split("/").pop() ?? "video.mp4",
        mediaType: "video/mp4",
      });

      const result = await publishTikTokPost({
        accountId: tiktokAccountId,
        mediaId,
        caption: captionWithTags,
      });
      platformPostId = result.postId;

      await service
        .from("social_content")
        .update({ status: "posted", posted_at: new Date().toISOString(), platform_post_id: platformPostId })
        .eq("id", post.id);
      return { ok: true };
    }

    if (post.platform === "youtube") {
      if (!brand.socialapi_youtube_account_id) throw new Error("Brand has no connected SocialAPI.ai YouTube account");
      if (!post.video_asset_id) throw new Error("YouTube posts require a linked video asset");

      const { data: asset } = await service
        .from("social_video_assets")
        .select("final_path")
        .eq("id", post.video_asset_id)
        .maybeSingle();
      if (!asset?.final_path) throw new Error("Linked video asset has no final_path");
      const { data: signed, error: signError } = await service.storage
        .from(VIDEO_BUCKET)
        .createSignedUrl(asset.final_path, SIGNED_URL_TTL_SECONDS);
      if (signError || !signed) throw new Error("Failed to sign media URL for YouTube publish");

      // YouTube is the one platform with a distinct title field — hook is
      // already written to fit a short scroll-stopping line (<=80 chars),
      // well under YouTube's 100-char title cap. Falls back to the start
      // of the caption if a post has no hook.
      const result = await publishYouTubePost({
        accountId: brand.socialapi_youtube_account_id,
        mediaUrl: signed.signedUrl,
        title: rule.hook || rule.caption.slice(0, 100),
        description: captionWithTags,
      });
      platformPostId = result.postId;

      await service
        .from("social_content")
        .update({ status: "posted", posted_at: new Date().toISOString(), platform_post_id: platformPostId })
        .eq("id", post.id);
      return { ok: true };
    }

    if (post.platform === "facebook") {
      const { data: connection } = await service
        .from("social_connections")
        .select("fb_page_access_token")
        .eq("brand_id", post.brand_id)
        .maybeSingle();
      if (!connection) throw new Error("Brand not connected to a Facebook Page");
      if (!brand.fb_page_id) throw new Error("Brand has no connected fb_page_id");

      const kind = facebookPostKind(post);
      if (kind === "video") {
        const { data: asset } = await service
          .from("social_video_assets")
          .select("final_path")
          .eq("id", post.video_asset_id!)
          .maybeSingle();
        if (!asset?.final_path) throw new Error("Linked video asset has no final_path");
        const { data: signed, error: signError } = await service.storage
          .from(VIDEO_BUCKET)
          .createSignedUrl(asset.final_path, SIGNED_URL_TTL_SECONDS);
        if (signError || !signed) throw new Error("Failed to sign video URL for Facebook publish");
        const result = await publishFacebookVideoPost({
          pageId: brand.fb_page_id,
          pageAccessToken: connection.fb_page_access_token,
          videoUrl: signed.signedUrl,
          description: captionWithTags,
          title: rule.hook || undefined,
        });
        platformPostId = result.postId;
      } else if (kind === "photo") {
        const { data: signed, error: signError } = await service.storage
          .from(IMAGE_BUCKET)
          .createSignedUrl(post.image_path!, SIGNED_URL_TTL_SECONDS);
        if (signError || !signed) throw new Error("Failed to sign image URL for Facebook publish");
        const result = await publishFacebookPhotoPost({
          pageId: brand.fb_page_id,
          pageAccessToken: connection.fb_page_access_token,
          imageUrl: signed.signedUrl,
          caption: captionWithTags,
        });
        platformPostId = result.postId;
      } else {
        const result = await publishFacebookPost({
          pageId: brand.fb_page_id,
          pageAccessToken: connection.fb_page_access_token,
          message: captionWithTags,
        });
        platformPostId = result.postId;
      }
    } else {
      if (!brand.socialapi_account_id) throw new Error("Brand has no connected SocialAPI.ai Instagram account");

      let mediaUrl: string;
      let isVideo: boolean;
      if (post.video_asset_id) {
        const { data: asset } = await service
          .from("social_video_assets")
          .select("final_path")
          .eq("id", post.video_asset_id)
          .maybeSingle();
        if (!asset?.final_path) throw new Error("Linked video asset has no final_path");
        const { data: signed, error: signError } = await service.storage
          .from(VIDEO_BUCKET)
          .createSignedUrl(asset.final_path, SIGNED_URL_TTL_SECONDS);
        if (signError || !signed) throw new Error("Failed to sign media URL for Instagram publish");
        mediaUrl = signed.signedUrl;
        isVideo = true;
      } else if (post.image_path) {
        const { data: signed, error: signError } = await service.storage
          .from(IMAGE_BUCKET)
          .createSignedUrl(post.image_path, SIGNED_URL_TTL_SECONDS);
        if (signError || !signed) throw new Error("Failed to sign image URL for Instagram publish");
        mediaUrl = signed.signedUrl;
        isVideo = false;
      } else {
        throw new Error("Instagram posts require a linked video asset or a generated image");
      }

      const result = await publishInstagramPost({
        accountId: brand.socialapi_account_id,
        mediaUrl,
        isVideo,
        caption: captionWithTags,
      });
      platformPostId = result.postId;
    }

    await service
      .from("social_content")
      .update({ status: "posted", posted_at: new Date().toISOString(), platform_post_id: platformPostId })
      .eq("id", post.id);

    // A product brand's Facebook post (not Kids) gets a next-day copy on the Revalor Page.
    await scheduleRevalorEcho(service, post, brand.name, { caption: rule.caption, hook: rule.hook, link: rule.link });

    return { ok: true };
  } catch (err) {
    console.error(`[publishPost] post ${post.id} failed:`, err);
    await service
      .from("social_content")
      .update({ status: "failed", failure_reason: (err as Error).message, updated_at: new Date().toISOString() })
      .eq("id", post.id);
    return { ok: false, error: (err as Error).message };
  }
}
