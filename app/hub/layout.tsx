import type { Metadata } from "next";
import Link from "next/link";
import { HUB_DESCRIPTION, HUB_GET_LISTED_URL, HUB_NAME, HUB_TAGLINE } from "@/lib/hub/config";
import { hubOrigin } from "@/lib/hub/host";
import { hubLinker } from "@/lib/hub/request";

export const metadata: Metadata = {
  metadataBase: new URL(hubOrigin()),
  title: { default: `${HUB_NAME} — ${HUB_TAGLINE}`, template: `%s · ${HUB_NAME}` },
  description: HUB_DESCRIPTION,
  openGraph: { siteName: HUB_NAME, type: "website", title: HUB_NAME, description: HUB_DESCRIPTION, images: [] },
  twitter: { card: "summary", title: HUB_NAME, description: HUB_DESCRIPTION, images: [] },
};

export default async function HubLayout({ children }: { children: React.ReactNode }) {
  const href = await hubLinker();
  return (
    <div className="flex min-h-screen flex-col bg-off-white text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Link href={href("/")} className="flex items-baseline gap-2" data-testid="hub-home-link">
            <span className="text-xl font-bold tracking-tight text-navy-dark">Revalor</span>
            <span className="text-xl font-light tracking-tight text-amber-700">Hub</span>
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link href={href("/search")} className="text-slate-700 hover:text-navy">
              Browse
            </Link>
            <a
              href={HUB_GET_LISTED_URL}
              className="rounded-lg border border-navy px-3 py-1.5 font-medium text-navy hover:bg-navy hover:text-white"
            >
              Get listed
            </a>
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-slate-500 sm:flex-row sm:justify-between">
          <p>
            {HUB_NAME} · A{" "}
            <a href="https://revalorllc.com" className="underline hover:text-navy">
              Revalor
            </a>{" "}
            company
          </p>
          <p>
            Own a local business?{" "}
            <a href={HUB_GET_LISTED_URL} className="font-medium text-navy hover:underline">
              Get your business listed
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
