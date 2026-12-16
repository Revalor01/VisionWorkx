import "server-only";
// Server side of the Hub client editor: loads the live listing + draft with the service
// role (callers MUST have checked the user owns the workspace first — requireOwner /
// requireWorkspace role === "owner"), and tidies up photos nobody uses any more.

import { modulesServiceClient } from "@/lib/modules/supabase";
import { draftFromLive, draftImages, HUB_MEDIA_BUCKET, mediaPrefix, ownMediaPath, type DraftContext, type HubDraft, type LiveListing } from "./editor";
import { TEMPLATES, type TemplateKey } from "./templates";
import type { HubCategory, HubSectionType, HubTier, HubStatus } from "./types";

const LIVE_COLUMNS =
  "workspace_id, slug, tier, status, subdomain, is_sample, business_name, tagline, about, phone, email, website_url, street, city, region, " +
  "postal_code, show_address, service_area, socials, veteran_owned, logo_url, hero_url, hours, template_key, theme";

export interface EditorState {
  slug: string;
  tier: HubTier;
  status: HubStatus;
  subdomain: string | null;
  isSample: boolean;
  live: HubDraft;
  draft: HubDraft | null;
  draftUpdatedAt: string | null;
  categories: Pick<HubCategory, "slug" | "name">[];
  ctx: DraftContext;
}

export async function loadEditorState(workspaceId: string): Promise<EditorState | null> {
  const db = modulesServiceClient();
  const { data: row } = await db.from("vw_hub_listings").select(LIVE_COLUMNS).eq("workspace_id", workspaceId).maybeSingle();
  if (!row) return null;
  const l = row as unknown as LiveListing & { slug: string; tier: HubTier; status: HubStatus; subdomain: string | null; is_sample: boolean };
  const [sections, linked, cats, draft] = await Promise.all([
    db.from("vw_hub_sections").select("type, visible, content, position").eq("workspace_id", workspaceId),
    db.from("vw_hub_listing_categories").select("is_primary, vw_hub_categories(slug)").eq("workspace_id", workspaceId),
    db.from("vw_hub_categories").select("slug, name").eq("active", true).order("position"),
    db.from("vw_hub_drafts").select("data, updated_at").eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  const linkedSlugs = ((linked.data ?? []) as unknown as { is_primary: boolean; vw_hub_categories: { slug: string } | null }[])
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
    .map((x) => x.vw_hub_categories?.slug)
    .filter((x): x is string => !!x);
  const live = draftFromLive(
    l,
    (sections.data ?? []) as { type: HubSectionType; visible: boolean; content: Record<string, unknown>; position: number }[],
    linkedSlugs,
  );
  const tk = (l.template_key in TEMPLATES ? l.template_key : "trades") as TemplateKey;
  const ctx: DraftContext = {
    tier: l.tier,
    workspaceId,
    mediaPrefix: mediaPrefix(process.env.NEXT_PUBLIC_MODULES_SUPABASE_URL ?? process.env.MODULES_SUPABASE_URL ?? ""),
    publishedImages: new Set(draftImages(live)),
    categorySlugs: new Set((cats.data ?? []).map((c) => c.slug)),
    current: { template_key: tk, theme: live.theme, veteran_owned: live.profile.veteran_owned },
  };
  return {
    slug: l.slug,
    tier: l.tier,
    status: l.status,
    subdomain: l.subdomain,
    isSample: l.is_sample,
    live,
    draft: (draft.data?.data as HubDraft | undefined) ?? null,
    draftUpdatedAt: draft.data?.updated_at ?? null,
    categories: cats.data ?? [],
    ctx,
  };
}

/**
 * Deletes photos in the workspace's folder that neither `keep` draft uses. Only files
 * older than 30 minutes go, so an upload still being placed in another tab survives.
 */
export async function cleanupMedia(ctx: DraftContext, keep: (HubDraft | null)[]): Promise<number> {
  const db = modulesServiceClient();
  const used = new Set(
    keep.flatMap((d) => (d ? draftImages(d) : [])).map((u) => ownMediaPath(u, ctx)).filter((x): x is string => !!x),
  );
  const { data: files } = await db.storage.from(HUB_MEDIA_BUCKET).list(ctx.workspaceId, { limit: 1000 });
  const cutoff = Date.now() - 30 * 60 * 1000;
  const stale = (files ?? [])
    .filter((f) => f.id && new Date(f.created_at ?? 0).getTime() < cutoff)
    .map((f) => `${ctx.workspaceId}/${f.name}`)
    .filter((path) => !used.has(path));
  if (stale.length) await db.storage.from(HUB_MEDIA_BUCKET).remove(stale);
  return stale.length;
}
