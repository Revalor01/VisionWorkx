import type { Metadata } from "next";
import Link from "next/link";
import { Red_Hat_Display, Red_Hat_Text } from "next/font/google";
import { HUB_DESCRIPTION, HUB_JOIN_PATH, HUB_NAME, HUB_TAGLINE, hubSignInUrl } from "@/lib/hub/config";
import { hubOrigin } from "@/lib/hub/host";
import { hubLinker } from "@/lib/hub/request";
import SiteHeader, { type NavLink } from "./_components/SiteHeader";
import HubTracker from "./_components/HubTracker";
import "./hub.css";
import "./hub2.css";

const display = Red_Hat_Display({ subsets: ["latin"], weight: ["500", "600", "700", "800", "900"], variable: "--font-hub-display", display: "swap" });
const text = Red_Hat_Text({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-hub-text", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(hubOrigin()),
  title: { default: `${HUB_NAME} — ${HUB_TAGLINE}`, template: `%s · ${HUB_NAME}` },
  description: HUB_DESCRIPTION,
  openGraph: { siteName: HUB_NAME, type: "website", title: HUB_NAME, description: HUB_DESCRIPTION, images: [] },
  twitter: { card: "summary", title: HUB_NAME, description: HUB_DESCRIPTION, images: [] },
};

export default async function HubLayout({ children }: { children: React.ReactNode }) {
  const href = await hubLinker();
  const home = href("/");
  const join = href(HUB_JOIN_PATH);
  const links: NavLink[] = [
    { label: "Discover", href: href("/search") },
    { label: "Categories", href: `${home}#categories` },
    { label: "Veteran-Owned", href: `${href("/search")}?veteran=1` },
    { label: "For Business", href: href("/for-business") },
  ];
  return (
    <div className={`${display.variable} ${text.variable} hub-root`} style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <a href="#hub-main" className="h2-skip">
        Skip to content
      </a>
      <HubTracker endpoint={href("/e")} />
      <SiteHeader home={home} links={links} signIn={hubSignInUrl()} join={join} />
      <main id="hub-main" style={{ flex: 1 }}>
        {children}
      </main>
      <footer className="h2-footer">
        <div className="h2-footer-grid">
          <div className="h2-footer-brand">
            <span className="h2-logo-text">
              Revalor <em>Hub</em>
            </span>
            <p>
              Helping local customers find local businesses. A{" "}
              <a href="https://revalorllc.com">Revalor LLC</a> company.
            </p>
            <Link href={join} className="h2-btn h2-btn-primary" style={{ marginTop: 20 }}>
              Get Listed FREE
            </Link>
          </div>
          <div className="h2-footer-col">
            <strong>Discover</strong>
            <Link href={href("/search")}>Browse businesses</Link>
            <Link href={`${home}#categories`}>Categories</Link>
            <Link href={`${href("/search")}?veteran=1`}>Veteran-Owned</Link>
          </div>
          <div className="h2-footer-col">
            <strong>For business</strong>
            <Link href={href("/for-business")}>For Business</Link>
            <Link href={href("/pricing")}>Plans &amp; Pricing</Link>
            <Link href={href("/microsite-vs-website")}>Why a microsite</Link>
            <a href={hubSignInUrl()}>Owner sign in</a>
          </div>
          <div className="h2-footer-col">
            <strong>Revalor</strong>
            <a href="https://revalorllc.com">About Revalor</a>
            <a href="mailto:info@revalorllc.com">Contact &amp; help</a>
            <Link href={href("/terms")}>Terms of Service</Link>
            <Link href={href("/privacy")}>Privacy Policy</Link>
            <Link href={href("/prohibited-businesses")}>Prohibited businesses</Link>
          </div>
        </div>
        <div className="h2-footer-base">
          <span>© {new Date().getFullYear()} Revalor LLC</span>
          <span>Listings are provided by the businesses themselves.</span>
        </div>
      </footer>
    </div>
  );
}
