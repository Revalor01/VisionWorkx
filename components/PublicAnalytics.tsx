"use client";

import Script from "next/script";
import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

// Cloudflare Web Analytics, on public marketing pages only. Never on client-site modules
// (/m, /b), private links (/try/<token>) or signed-in pages. /try is left out because it
// moves straight to a /try/<token> link.
// spa:false stops the beacon following in-app navigation off these pages.
const PUBLIC_PATHS = ["/", "/start", "/web-app-vs-web-page"];
const isPublic = (path: string) => PUBLIC_PATHS.includes(path);

// Client microsites (<name>.sites.revalorllc.com) also have a "/" — they are the
// client's site, not ours, so no Revalor analytics there.
const isClientSite = (host: string) => host.endsWith(".sites.revalorllc.com");

export default function PublicAnalytics() {
  const pathname = usePathname();
  // Server render: assume a client site (render nothing); the browser decides on hydration.
  const clientSite = useSyncExternalStore(
    () => () => {},
    () => isClientSite(window.location.hostname),
    () => true,
  );
  if (!isPublic(pathname) || clientSite) return null;
  return (
    <Script
      type="module"
      src="https://static.cloudflareinsights.com/beacon.min.js"
      data-cf-beacon='{"token": "23ca60e4008c4e20b5d4655f851af8a2", "spa": false}'
      strategy="afterInteractive"
    />
  );
}
