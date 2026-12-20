import { DEMO_VIEW_LABELS, FEATURE_INFO, FEATURES, serializeDemoView, type DemoView } from "@/lib/modules/entitlements";
import { limitsFor } from "@/lib/modules/plans";

// Demo workspace only: choose what a customer would see. Plain links and a GET
// form (no JavaScript), so it works the same in front of a client.
export default function DemoViewBar({ slug, view }: { slug: string; view: DemoView }) {
  const current = view.kind === "custom" ? "custom" : serializeDemoView(view);
  const action = `/workspace/${slug}/demo-view`;
  const limits = view.kind === "plan" ? limitsFor(view.plan) : null;
  return (
    <section aria-label="Demo view" data-testid="demo-bar" className="border-b border-amber-200 bg-amber-50">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-sm">
        <span className="font-semibold text-amber-900">View as</span>
        <div className="flex flex-wrap gap-1">
          {DEMO_VIEW_LABELS.map((v) => (
            <a
              key={v.key}
              href={`${action}?view=${v.key}`}
              aria-current={current === v.key ? "true" : undefined}
              className={`rounded-full px-3 py-1 font-medium ${current === v.key ? "bg-amber-600 text-white" : "bg-white text-amber-900 hover:bg-amber-100"}`}
            >
              {v.label}
            </a>
          ))}
        </div>
        <form action={action} method="get" className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="view" value="custom" />
          <span className="text-amber-900">or hide:</span>
          {FEATURES.map((f) => (
            <label key={f} className="flex items-center gap-1 text-amber-900">
              <input type="checkbox" name="hide" value={f} defaultChecked={view.kind === "custom" && view.masked.includes(f)} />
              {FEATURE_INFO[f].label}
            </label>
          ))}
          <button className="rounded-full bg-white px-3 py-1 font-medium text-amber-900 hover:bg-amber-100">Apply</button>
        </form>
        {limits && (
          <span className="text-xs text-amber-800">
            {view.kind === "plan" ? view.plan : ""} limits: {limits.modules} modules · {limits.submissionsPerMonth.toLocaleString("en-US")} submissions/mo · {limits.emailsPerMonth.toLocaleString("en-US")} emails/mo
          </span>
        )}
        <span className="ml-auto text-xs text-amber-700">Only you see this bar. It changes the menu, not the data.</span>
      </div>
    </section>
  );
}
