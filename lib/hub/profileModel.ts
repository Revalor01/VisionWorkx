// Everything a business page needs, worked out once: contact links (gated by tier), the
// parts of each stored section, hours, "open now" and which design to show. Pure, so the
// four designs stay thin and the rules are unit-tested.

import { brandThemeFor } from "./brandTheme";
import { HUB_NAME } from "./config";
import { type PageDesign, type OpenState, openState, pageDesign, summarizeHours } from "./design";
import { directionsHref, displayAddress, displayHost, mailtoHref, safeHttpUrl, telHref } from "./format";
import { hasHours, hoursRows } from "./hours";
import { hubUrl } from "./host";
import type { ParsedSection } from "./sections";
import { siteOrigin } from "./sites";
import { can } from "./tiers";
import type { HubCategory, HubListingWithCategories } from "./types";

type Of<T extends ParsedSection["type"]> = Extract<ParsedSection, { type: T }>;

export interface ProfileModel {
  design: PageDesign;
  /** CSS-variable colour overrides for `.hub-root`, from the paid listing's chosen preset; null on the free tier. */
  brand: Record<string, string> | null;
  url: string;
  primary: HubCategory | undefined;
  crumbs: { name: string; url: string }[];
  tel: string | null;
  directions: string | null;
  website: string | null;
  websiteLabel: string | null;
  mailto: string | null;
  address: string | null;
  hero: string | null;
  logo: string | null;
  hoursRows: [string, string][];
  hoursSummary: string;
  open: OpenState | null;
  services: Of<"services">["items"];
  servicesTitle: string;
  faq: Of<"faq"> | null;
  testimonials: Of<"testimonials"> | null;
  gallery: Of<"gallery">["images"];
  galleryTitle: string;
  cta: Of<"cta"> | null;
}

export function profileModel(listing: HubListingWithCategories, sections: ParsedSection[], now: Date, timeZone: string): ProfileModel {
  const url = hubUrl(`/b/${listing.slug}`);
  const primary = listing.categories[0];
  const clicks = can(listing, "click_actions");
  const website = listing.subdomain && can(listing, "microsite") ? siteOrigin(listing.subdomain) : safeHttpUrl(listing.website_url);
  const crumbs = [{ name: HUB_NAME, url: hubUrl("/") }];
  if (primary) crumbs.push({ name: primary.name, url: hubUrl(`/c/${primary.slug}`) });
  crumbs.push({ name: listing.business_name, url });

  const services = sections.find((s): s is Of<"services"> => s.type === "services");
  const gallery = sections.find((s): s is Of<"gallery"> => s.type === "gallery");
  // Only paid tiers get a distinct design + their brand colour; the free Listing tier is
  // locked to the standard Classic look so a downgrade can never leave a paid design live.
  const styled = can(listing, "styling");
  return {
    design: styled ? pageDesign(listing.template_key) : "classic",
    brand: brandThemeFor(listing),
    url,
    primary,
    crumbs,
    tel: clicks ? telHref(listing.phone) : null,
    directions: clicks ? directionsHref(listing) : null,
    website,
    websiteLabel: website ? displayHost(website) : null,
    mailto: mailtoHref(listing.email),
    address: displayAddress(listing),
    hero: safeHttpUrl(listing.hero_url),
    logo: safeHttpUrl(listing.logo_url),
    hoursRows: hasHours(listing.hours) ? hoursRows(listing.hours) : [],
    hoursSummary: summarizeHours(listing.hours),
    open: openState(listing.hours, now, timeZone),
    services: services?.items ?? [],
    servicesTitle: services?.title ?? "Services",
    faq: sections.find((s): s is Of<"faq"> => s.type === "faq") ?? null,
    testimonials: sections.find((s): s is Of<"testimonials"> => s.type === "testimonials") ?? null,
    gallery: gallery?.images ?? [],
    galleryTitle: gallery?.title ?? "Photos",
    cta: sections.find((s): s is Of<"cta"> => s.type === "cta") ?? null,
  };
}
