import type { Metadata } from "next";
import Link from "next/link";
import { Red_Hat_Display, Red_Hat_Text } from "next/font/google";
import { HUB_DESCRIPTION, HUB_NAME, HUB_TAGLINE } from "@/lib/hub/config";
import { hubOrigin } from "@/lib/hub/host";
import { hubLinker } from "@/lib/hub/request";
import { LogoMark } from "./_components/Icons";
import "./hub.css";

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
  return (
    <div className={`${display.variable} ${text.variable} hub-root`} style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <header className="hub-header hub-pad">
        <nav className="hub-nav" aria-label="Main">
          <Link href={href("/")} className="hub-logo" data-testid="hub-home-link">
            <LogoMark />
            <span style={{ color: "#fff", fontWeight: 800 }}>
              Revalor <span style={{ fontWeight: 500, color: "#f0a37a" }}>Hub</span>
            </span>
          </Link>
          <div className="hub-nav-right">
            <div className="hub-navlinks">
              <Link href={`${href("/")}#categories`}>Categories</Link>
              <Link href={`${href("/")}#featured`}>Featured</Link>
              <Link href={`${href("/search")}?veteran=1`}>Veteran-owned</Link>
              <Link href={href("/search")}>Browse</Link>
            </div>
            <Link href={href("/get-listed")} className="hub-btn hub-btn-white hub-btn-pill" style={{ minHeight: 44, padding: "0 20px", fontSize: 15 }}>
              Get listed
            </Link>
          </div>
        </nav>
      </header>
      <main style={{ flex: 1 }}>{children}</main>
      <footer className="hub-footer">
        <div className="hub-footer-grid">
          <div className="hub-footer-brand">
            <span style={{ fontFamily: "var(--hub-display)", fontWeight: 800, fontSize: 22, color: "#fff" }}>
              Revalor <span style={{ fontWeight: 500, color: "#f0a37a" }}>Hub</span>
            </span>
            <p style={{ marginTop: 12, maxWidth: 340, fontSize: 15 }}>
              A directory of local businesses. A{" "}
              <a href="https://revalorllc.com" style={{ textDecoration: "underline" }}>
                Revalor
              </a>{" "}
              company.
            </p>
          </div>
          <div className="hub-footer-col">
            <strong>Explore</strong>
            <Link href={`${href("/")}#categories`}>Categories</Link>
            <Link href={`${href("/")}#featured`}>Featured</Link>
            <Link href={`${href("/search")}?veteran=1`}>Veteran-owned</Link>
          </div>
          <div className="hub-footer-col">
            <strong>For businesses</strong>
            <Link href={href("/get-listed")}>Get your business listed</Link>
            <Link href={`${href("/get-listed")}#plans`}>Pricing</Link>
            <Link href={href("/microsite-vs-website")}>Why a microsite</Link>
          </div>
          <div className="hub-footer-col">
            <strong>Legal</strong>
            <Link href={href("/terms")}>Terms of Service</Link>
            <Link href={href("/privacy")}>Privacy Policy</Link>
            <Link href={href("/prohibited-businesses")}>Prohibited businesses</Link>
          </div>
        </div>
        <div className="hub-footer-base">
          <span>© {new Date().getFullYear()} Revalor LLC</span>
        </div>
      </footer>
    </div>
  );
}
