import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/modules/workspace";
import { loadEditorState } from "@/lib/hub/editorServer";
import { hubUrl } from "@/lib/hub/host";
import { siteOrigin } from "@/lib/hub/sites";
import { TEMPLATES } from "@/lib/hub/templates";
import { can, sectionAllowed, TIER_LABELS } from "@/lib/hub/tiers";
import { SECTION_TYPES } from "@/lib/hub/editor";
import HubEditor from "@/components/hub/HubEditor";

export const metadata = { title: "Hub listing — VisionWorkx" };

export default async function WorkspaceHubPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const { workspace, role } = await requireWorkspace(slug);
  if (role !== "owner") redirect(`/workspace/${slug}`);
  const state = await loadEditorState(workspace.id);
  if (!state) {
    return (
      <div className="max-w-2xl rounded-xl border border-gray-200 bg-white p-6">
        <h1 className="text-xl font-bold text-navy-dark">Revalor Hub</h1>
        <p className="mt-2 text-gray-600">Your business isn&apos;t listed on Revalor Hub yet. Contact Revalor to get listed.</p>
      </div>
    );
  }
  const hasSite = can(state.tier, "microsite") && !!state.subdomain;
  return (
    <HubEditor
      slug={workspace.slug}
      tierLabel={TIER_LABELS[state.tier]}
      status={state.status}
      initial={state.draft ?? state.live}
      hasDraft={!!state.draft}
      draftUpdatedAt={state.draftUpdatedAt}
      categories={state.categories}
      sectionTypes={SECTION_TYPES.filter((t) => sectionAllowed(state.tier, t))}
      canStyle={state.tier !== "listing"}
      templates={Object.values(TEMPLATES).map((t) => ({
        key: t.key,
        label: t.label,
        themes: t.themes.map((th) => ({ key: th.key, label: th.label, brand: th.brand, accent: th.accent })),
      }))}
      liveUrls={{ profile: hubUrl(`/b/${state.slug}`), site: hasSite ? siteOrigin(state.subdomain!) : null }}
    />
  );
}
