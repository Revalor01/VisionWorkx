import { NextRequest, NextResponse } from "next/server";
import { createServerClient, createServiceClient } from "@/lib/supabase";
import { isAdmin } from "@/lib/social/authGuard";
import { accountPlatform, linkedinProductPage, parseAccount, postCampaign, postText } from "@/lib/social/linkedinFeed";
import { getOrCreateShortLink, shortLinkBase, withUtm } from "@/lib/social/shortLinks";

export const runtime = "nodejs";

// The post text exactly as it should appear on LinkedIn — hook, caption, the
// tracked product link, hashtags — for the "Copy caption + hashtags" button on
// a post you post by hand (a video post, say). A scheduled post gets this link
// from the feed; a hand-posted one bypasses the feed, so without this its link
// would be missing and its clicks wouldn't count. Same tracked /go link the
// feed builds (same campaign + platform), so clicks aggregate and the caption
// matches an automated post. ?account=page (default) | profile.
export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!isAdmin(user)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const account = parseAccount(req.nextUrl.searchParams.get("account"));
  const service = createServiceClient();

  const { data: post, error } = await service
    .from("linkedin_posts")
    .select("hook, caption, hashtags, product")
    .eq("id", id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!post) return NextResponse.json({ error: "Post not found" }, { status: 404 });

  // Reuse this post + account's tracked link if the feed (or a prior copy)
  // already made one; otherwise mint it. A failed link falls back to the plain
  // product page so the copy still carries a working link.
  const destination = withUtm(linkedinProductPage(post.product), { source: "linkedin", campaign: "linkedin", content: account });
  const campaign = postCampaign(id);
  const platform = accountPlatform(account);
  let link: string;
  const { data: existing } = await service
    .from("short_links")
    .select("code")
    .eq("campaign", campaign)
    .eq("platform", platform)
    .limit(1)
    .maybeSingle();
  if (existing) {
    link = `${shortLinkBase()}/go/${existing.code}`;
  } else {
    try {
      link = await getOrCreateShortLink(service, { destinationUrl: destination, platform, campaign });
    } catch (e) {
      console.error("[social/linkedin/share-text] short link failed:", id, (e as Error).message);
      link = destination;
    }
  }

  return NextResponse.json({ text: postText(post, link) });
}
