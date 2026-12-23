"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { classifyListingClick } from "@/lib/hub/events";
import { setTrackEndpoint, track } from "./track";

/**
 * Privacy-friendly usage counts for the Hub (no cookies, nothing personal):
 * - a view of a business profile, and its Call / Directions / Website taps (also from cards);
 * - Get Listed FREE clicks (any link to /join) and Plans & Pricing views.
 * Everything else in the funnel is recorded on the server when it happens.
 */
export default function HubTracker({ endpoint }: { endpoint: string }) {
  const pathname = usePathname();

  useEffect(() => {
    setTrackEndpoint(endpoint);
  }, [endpoint]);

  useEffect(() => {
    const profile = document.querySelector<HTMLElement>("[data-hub-profile][data-hub-listing]");
    if (profile) track("hub_profile_view", { slug: profile.dataset.hubListing, source: "profile" });
    if (/\/pricing\/?$/.test(pathname)) track("hub_pricing_viewed");
  }, [pathname]);

  useEffect(() => {
    function onClick(ev: MouseEvent) {
      const a = (ev.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      const href = a.getAttribute("href") ?? "";
      const listing = a.closest<HTMLElement>("[data-hub-listing]");
      if (listing) {
        const event = classifyListingClick(href, listing.dataset.hubWebsite || null);
        if (event) track(event, { slug: listing.dataset.hubListing, source: listing.dataset.hubSource });
        return;
      }
      let path = "";
      try {
        path = new URL(a.href, window.location.href).pathname;
      } catch {
        return;
      }
      if (/\/join\/?$/.test(path) && !/\/join\/?$/.test(window.location.pathname)) {
        track("hub_cta_get_listed_click", { source: a.dataset.hubSource ?? (a.closest("header") ? "header" : a.closest("footer") ? "footer" : "page") });
      }
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
