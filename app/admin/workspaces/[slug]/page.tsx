import { notFound, redirect } from "next/navigation";
import { isOperator } from "@/lib/modules/adminGuard";
import { modulesConfigured, modulesServiceClient } from "@/lib/modules/supabase";
import { computeAccess, FEATURE_INFO, FEATURES, isDemoWorkspace } from "@/lib/modules/entitlements";
import { limitsFor } from "@/lib/modules/plans";
import { getSignupForWorkspace } from "@/lib/hub/signupServer";

export const dynamic = "force-dynamic";
export const metadata = { title: "Workspace preview — VisionWorkx admin", robots: { index: false, follow: false } };

const fmt = (v: string | null | undefined) => (v ? new Date(v).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "—");

// Read-only look at a customer's workspace for the operator (revalor-admin /workspaces links here).
// Admin check = the same isOperator() as /admin/modules. Reads with the service client on the server
// only; nothing here writes, and no secrets (webhook URL, Stripe ids, tokens) are selected.
export default async function WorkspacePreviewPage(props: { params: Promise<{ slug: string }> }) {
  if (!(await isOperator())) redirect("/dashboard");
  if (!modulesConfigured()) notFound();
  const { slug } = await props.params;
  const db = modulesServiceClient();
  const { data: ws } = await db
    .from("vw_workspaces")
    .select("id, name, slug, plan, billing_status, trial_ends_at, current_period_end, created_at, notification_email, time_zone, domains")
    .eq("slug", slug)
    .maybeSingle();
  if (!ws) notFound();

  const [{ data: mods }, { data: subs }, { data: emails }, { data: listing }, { data: members }, signup] = await Promise.all([
    db.from("vw_modules").select("id, name, type, status, created_at").eq("workspace_id", ws.id).order("created_at", { ascending: false }),
    db.from("vw_submissions").select("id, module_id, data, status, created_at").eq("workspace_id", ws.id).order("created_at", { ascending: false }).limit(25),
    db.from("vw_email_log").select("id, kind, to_email, subject, status, created_at").eq("workspace_id", ws.id).order("created_at", { ascending: false }).limit(25),
    db.from("vw_hub_listings").select("slug, business_name, tier, status").eq("workspace_id", ws.id).maybeSingle(),
    db.from("vw_workspace_members").select("role").eq("workspace_id", ws.id),
    getSignupForWorkspace(ws.id),
  ]);
  const modules = mods ?? [];
  const access = computeAccess({
    billingStatus: ws.billing_status,
    inHub: !!listing,
    isOwner: true,
    hasBookingModule: modules.some((m) => m.type === "booking"),
    hasAnyModule: modules.length > 0,
  });
  const limits = limitsFor(ws.plan);
  const moduleName = Object.fromEntries(modules.map((m) => [m.id, m.name]));
  const summary = (d: unknown) =>
    Object.entries((d ?? {}) as Record<string, unknown>)
      .filter(([, v]) => typeof v === "string" || typeof v === "number")
      .slice(0, 3)
      .map(([k, v]) => `${k}: ${String(v).slice(0, 60)}`)
      .join(" · ");

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8" data-testid="workspace-preview">
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
        <strong>Read-only preview</strong> for the operator. Nothing here can be changed, and the customer isn&apos;t signed in.
      </div>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-500">Workspace · {ws.slug}</p>
          <h1 className="text-2xl font-bold text-navy-dark">{ws.name}</h1>
        </div>
        <div className="flex gap-3 text-sm">
          {isDemoWorkspace(ws.slug) && <a className="font-semibold text-navy-dark underline" href={`/workspace/${ws.slug}`}>Open demo workspace</a>}
          <a className="font-semibold text-navy-dark underline" href="/admin/modules">All workspaces</a>
        </div>
      </header>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="font-semibold text-navy-dark">Plan & billing</h2>
          <dl className="mt-2 space-y-1 text-sm text-gray-700">
            <div>Plan: <strong>{ws.plan ?? "—"}</strong> · {ws.billing_status ?? "none"}</div>
            <div>Trial ends: {fmt(ws.trial_ends_at)}</div>
            <div>Period ends: {fmt(ws.current_period_end)}</div>
            <div>Created: {fmt(ws.created_at)}</div>
            <div>Members: {(members ?? []).length} · Alerts to: {ws.notification_email ?? "—"}</div>
            <div className="text-xs text-gray-500">Limits: {limits.modules} modules · {limits.submissionsPerMonth.toLocaleString("en-US")} submissions/mo · {limits.emailsPerMonth.toLocaleString("en-US")} emails/mo</div>
          </dl>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4" data-testid="preview-menu">
          <h2 className="font-semibold text-navy-dark">Their menu</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {FEATURES.map((f) => (
              <li key={f} className={access[f] === "included" ? "text-gray-800" : "text-gray-400"}>
                {FEATURE_INFO[f].label} — {access[f] === "included" ? "open" : access[f] === "locked" ? "locked 🔒" : "not shown"}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="font-semibold text-navy-dark">Revalor Hub</h2>
          {listing ? (
            <div className="mt-2 space-y-1 text-sm text-gray-700">
              <div>{listing.business_name} · {listing.tier} · {listing.status}</div>
              <div>Plan: {signup ? `${signup.tier} ${signup.billing}, ${signup.status}` : "no signup record"}</div>
              {signup?.ends_at && <div>Ends: {fmt(signup.ends_at)}</div>}
            </div>
          ) : (
            <p className="mt-2 text-sm text-gray-500">Not in the Hub.</p>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-4">
        <h2 className="font-semibold text-navy-dark">Modules ({modules.length})</h2>
        {modules.length === 0 ? <p className="mt-2 text-sm text-gray-500">None built yet.</p> : (
          <ul className="mt-2 divide-y divide-gray-100 text-sm">
            {modules.map((m) => (<li key={m.id} className="flex justify-between py-1.5"><span>{m.name} <span className="text-gray-500">({m.type})</span></span><span className="text-gray-600">{m.status}</span></li>))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-4">
        <h2 className="font-semibold text-navy-dark">Latest submissions (25)</h2>
        {(subs ?? []).length === 0 ? <p className="mt-2 text-sm text-gray-500">None yet.</p> : (
          <ul className="mt-2 divide-y divide-gray-100 text-sm">
            {(subs ?? []).map((s) => (
              <li key={s.id} className="py-1.5">
                <div className="flex justify-between"><span className="font-medium">{moduleName[s.module_id] ?? "Module"}</span><span className="text-gray-600">{s.status} · {fmt(s.created_at)}</span></div>
                <div className="text-gray-600">{summary(s.data)}</div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-4">
        <h2 className="font-semibold text-navy-dark">Emails sent (25)</h2>
        {(emails ?? []).length === 0 ? <p className="mt-2 text-sm text-gray-500">None yet.</p> : (
          <ul className="mt-2 divide-y divide-gray-100 text-sm">
            {(emails ?? []).map((e) => (<li key={e.id} className="flex justify-between gap-3 py-1.5"><span>{e.kind} to {e.to_email}: {e.subject}</span><span className="shrink-0 text-gray-600">{e.status} · {fmt(e.created_at)}</span></li>))}
          </ul>
        )}
      </section>
    </main>
  );
}
