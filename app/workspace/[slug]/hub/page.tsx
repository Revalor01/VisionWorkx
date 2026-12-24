import { redirect } from "next/navigation";
import { requireFeature } from "@/lib/modules/workspaceAccess";
import { loadEditorState } from "@/lib/hub/editorServer";
import { hubUrl } from "@/lib/hub/host";
import { siteOrigin } from "@/lib/hub/sites";
import { TEMPLATES } from "@/lib/hub/templates";
import { can, sectionAllowed, TIER_LABELS } from "@/lib/hub/tiers";
import { SECTION_TYPES } from "@/lib/hub/editor";
import HubEditor from "@/components/hub/HubEditor";
import HubPlanPanel from "@/components/hub/HubPlanPanel";
import { planById } from "@/lib/hub/getListed";
import { getSignupForWorkspace, previewCancel } from "@/lib/hub/signupServer";
import { latestAcceptedTermsVersion, reacceptanceRequired } from "@/lib/hub/acceptanceServer";
import { CURRENT_TERMS_VERSION, LEGAL_PATHS } from "@/lib/hub/legal";
import HubTermsGate from "@/components/hub/HubTermsGate";
import HubReviewCard from "@/components/hub/HubReviewCard";
import { canSubmit, reviewCard, submissionGaps } from "@/lib/hub/review";
import { loadReviewInfo } from "@/lib/hub/reviewServer";
import { listingTotals } from "@/lib/hub/eventsServer";
import HubPerformance from "@/components/hub/HubPerformance";
import HubUpgradeCard from "@/components/hub/HubUpgradeCard";
import { PLANS } from "@/lib/hub/getListed";
import { isStepUp, UPGRADE_PLANS } from "@/lib/hub/upgrade";

export const metadata = { title: "Hub listing — VisionWorkx" };

export default async function WorkspaceHubPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const { workspace, role } = await requireFeature(slug, "hub");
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
  const signup = await getSignupForWorkspace(workspace.id);
  const cancel = signup ? previewCancel(signup) : null;
  const mustAccept = signup ? reacceptanceRequired(signup.status, await latestAcceptedTermsVersion(signup.email)) : false;
  const review = await loadReviewInfo(workspace.id);
  const card = review ? reviewCard(state.status, review.review_status, review.review_note) : null;
  const totals = state.status === "active" ? await listingTotals(workspace.id) : null;
  // A paid plan in place (or ended) gets the plan panel; an upgrade still waiting for payment doesn't.
  const pendingUpgrade = signup && signup.kind === "upgrade" && (signup.status === "enquiry" || signup.status === "approved") ? signup : null;
  const planSignup = signup && !["enquiry", "approved", "declined"].includes(signup.status) ? signup : null;
  const hasPaidPlan = planSignup?.status === "active" || planSignup?.status === "canceling";
  const upgradeOptions = hasPaidPlan
    ? []
    : PLANS.filter((p) => UPGRADE_PLANS.includes(p.id) && isStepUp(state.tier, p.id)).map((p) => ({ id: p.id, name: p.name, blurb: p.blurb, monthly: p.monthly, yearly: p.yearly, setup: p.setup }));
  return (
    <>
      {mustAccept ? (
        <HubTermsGate
          slug={workspace.slug}
          version={CURRENT_TERMS_VERSION}
          links={{ terms: hubUrl(LEGAL_PATHS.terms), privacy: hubUrl(LEGAL_PATHS.privacy), prohibited: hubUrl(LEGAL_PATHS.prohibited) }}
        />
      ) : null}
      {card && review ? (
        <HubReviewCard
          slug={workspace.slug}
          card={card}
          canSubmit={state.status !== "active" && canSubmit(review.review_status)}
          gaps={submissionGaps(state.live)}
          profileUrl={state.status === "active" ? hubUrl(`/b/${state.slug}`) : null}
          pricingUrl={null}
        />
      ) : null}
      {totals ? <HubPerformance totals={totals} hasWebsite={!!state.live.profile.website_url || hasSite} /> : null}
      {upgradeOptions.length || pendingUpgrade ? (
        <HubUpgradeCard
          slug={workspace.slug}
          options={upgradeOptions}
          pending={pendingUpgrade ? { plan: pendingUpgrade.tier, status: pendingUpgrade.status as "enquiry" | "approved" } : null}
          pricingUrl={hubUrl("/pricing")}
        />
      ) : null}
      {planSignup ? (
        <HubPlanPanel
          slug={workspace.slug}
          tierLabel={planById(planSignup.tier)?.name ?? TIER_LABELS[state.tier]}
          billing={planSignup.billing}
          status={planSignup.status}
          endsAt={planSignup.ends_at}
          initial={cancel && { kind: cancel.kind, charge: cancel.kind === "minimum_term" ? cancel.charge : 0, message: cancel.message }}
        />
      ) : null}
    <HubEditor
      slug={workspace.slug}
      tierLabel={TIER_LABELS[state.tier]}
      status={state.status}
      initial={state.draft ?? state.live}
      hasDraft={!!state.draft}
      draftUpdatedAt={state.draftUpdatedAt}
      categories={state.categories}
      sectionTypes={SECTION_TYPES.filter((t) => sectionAllowed(state.tier, t))}
      canStyle={can(state.tier, "styling")}
      canUpgrade={upgradeOptions.length > 0 && !pendingUpgrade}
      templates={Object.values(TEMPLATES).map((t) => ({
        key: t.key,
        label: t.label,
        themes: t.themes.map((th) => ({ key: th.key, label: th.label, brand: th.brand, accent: th.accent })),
      }))}
      liveUrls={{ profile: hubUrl(`/b/${state.slug}`), site: hasSite ? siteOrigin(state.subdomain!) : null }}
    />
    </>
  );
}
