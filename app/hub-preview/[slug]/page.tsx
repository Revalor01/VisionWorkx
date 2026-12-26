import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/modules/workspace";
import { loadEditorState } from "@/lib/hub/editorServer";
import type { HubDraft } from "@/lib/hub/editor";
import { sectionsFor } from "@/lib/hub/sections";
import { orderSections, templateFor, themeFor } from "@/lib/hub/templates";
import { can } from "@/lib/hub/tiers";
import type { HubListingWithCategories, HubSection } from "@/lib/hub/types";
import Profile from "../../hub/_components/Profile";
import Microsite from "../../sites/_components/Microsite";

// Owner-only preview of the Hub draft (or of what's live when there's no draft).
// /hub-preview/<workspace slug>?view=site|profile. Never indexed, never public.
// A free listing can also pass ?template=&preset= to see its directory page in a paid look.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Preview — Revalor Hub", robots: { index: false, follow: false } };

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ view?: string; template?: string; preset?: string }> };

export default async function HubPreviewPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { view, template: tryTemplate, preset } = await searchParams;
  const { workspace, role } = await requireWorkspace(slug);
  if (role !== "owner") redirect(`/workspace/${slug}`);
  const state = await loadEditorState(workspace.id);
  if (!state) redirect(`/workspace/${slug}`);

  const d: HubDraft = state.draft ?? state.live;
  const names = new Map(state.categories.map((c) => [c.slug, c.name]));
  const listing: HubListingWithCategories = {
    ...d.profile,
    workspace_id: workspace.id,
    slug: state.slug,
    tier: state.tier,
    status: state.status,
    subdomain: state.subdomain,
    is_sample: state.isSample,
    template_key: d.template_key,
    theme: d.theme,
    hours: d.hours,
    updated_at: new Date().toISOString(),
    categories: d.categories.map((s, i) => ({ id: s, slug: s, name: names.get(s) ?? s, description: null, position: i })),
  };
  // Display only, and only for plans that can't style: a paid look on the owner's own content.
  // Unknown values fall back to a real template / preset in templates.ts.
  const paidLook = !can(state.tier, "styling") && !!tryTemplate;
  const shown: HubListingWithCategories = paidLook
    ? { ...listing, tier: "microsite", subdomain: null, template_key: templateFor(tryTemplate).key, theme: { preset } }
    : listing;
  const raw: HubSection[] = d.sections.filter((s) => s.visible).map((s, i) => ({ id: String(i), type: s.type, position: i, content: s.content }));
  const sections = sectionsFor(state.tier, raw);
  const showSite = can(state.tier, "microsite") && view !== "profile";
  const template = templateFor(d.template_key);
  const tab = "rounded-md px-3 py-1 font-medium";

  return (
    <div>
      <div className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-2 bg-amber-400 px-4 py-2 text-sm text-slate-900">
        <p>
          <strong>Preview</strong> —{" "}
          {paidLook
            ? "a paid look, for comparison. Your live page keeps the Standard look and nothing is saved."
            : state.draft
              ? "your unpublished draft. Visitors can't see this yet."
              : "this is what's live now."}
        </p>
        <div className="flex items-center gap-2">
          {can(state.tier, "microsite") && (
            <>
              <Link href={`?view=site`} className={`${tab} ${showSite ? "bg-slate-900 text-white" : "bg-white/70"}`}>Your site</Link>
              <Link href={`?view=profile`} className={`${tab} ${!showSite ? "bg-slate-900 text-white" : "bg-white/70"}`}>Directory page</Link>
            </>
          )}
          <Link href={`/workspace/${slug}/hub`} className={`${tab} bg-white`} data-testid="preview-back">Back to editor</Link>
        </div>
      </div>
      {showSite ? (
        <Microsite listing={listing} sections={orderSections(template, sections)} template={template} theme={themeFor(template, d.theme)} />
      ) : (
        <Profile listing={shown} sections={sections} href={(p) => `/hub${p}`} preview />
      )}
    </div>
  );
}
