import type { Metadata } from "next";
import Link from "next/link";
import { requireWorkspace } from "@/lib/modules/workspace";
import { loadAccess } from "@/lib/modules/workspaceAccess";
import { FEATURE_INFO, type Feature } from "@/lib/modules/entitlements";
import DemoViewBar from "@/components/modules/DemoViewBar";
import SetupChecklist from "@/components/modules/SetupChecklist";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "VisionWorkx workspace", robots: { index: false, follow: false } };

export default async function WorkspaceLayout(props: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const { supabase, workspace, role, user } = await requireWorkspace(slug);
  const { access, demo } = await loadAccess(supabase, workspace, role);
  const base = `/workspace/${workspace.slug}`;
  const navItem = (f: Feature, root: string, path: string) => {
    const state = access[f];
    if (state === "hidden") return null;
    const label = FEATURE_INFO[f].label;
    const cls = "rounded-lg px-3 py-2 font-medium";
    if (state === "locked") {
      return (
        <Link key={f} href={`${root}/upgrade/${f}`} className={`${cls} text-gray-400 hover:bg-gray-100`} data-testid={`nav-${f}-locked`} title="Not on your plan">
          {label} <span aria-hidden="true">🔒</span>
        </Link>
      );
    }
    return (
      <Link key={f} href={`${root}${path}`} className={`${cls} text-gray-700 hover:bg-gray-100`} data-testid={`nav-${f}`}>
        {label}
      </Link>
    );
  };
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-500">VisionWorkx workspace</p>
            <p className="font-bold text-navy-dark">{workspace.name}</p>
          </div>
          <nav className="flex items-center gap-1 text-sm" aria-label="Workspace">
            {navItem("submissions", base, "")}
            {navItem("bookings", base, "/bookings")}
            {navItem("modules", base, "/modules")}
            {navItem("emails", base, "/emails")}
            {navItem("hub", base, "/hub")}
            <Link href={`${base}/billing`} className="rounded-lg px-3 py-2 font-medium text-gray-700 hover:bg-gray-100">Billing</Link>
            {role === "owner" && (
              <Link href={`${base}/settings`} className="rounded-lg px-3 py-2 font-medium text-gray-700 hover:bg-gray-100">Settings</Link>
            )}
            <form action="/workspace/signout" method="post">
              <button className="rounded-lg px-3 py-2 text-gray-500 hover:bg-gray-100" title={user.email ?? ""}>Sign out</button>
            </form>
          </nav>
        </div>
      </header>
      {demo && <DemoViewBar slug={workspace.slug} view={demo} />}
      <SetupChecklist workspaceId={workspace.id} slug={workspace.slug} isOwner={role === "owner"} />
      <main className="mx-auto max-w-6xl px-4 py-8">{props.children}</main>
    </div>
  );
}
