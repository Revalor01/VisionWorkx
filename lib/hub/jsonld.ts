// Structured data (schema.org JSON-LD) for Hub pages, so profiles qualify for
// Google's local-business rich results. Pure: takes a listing, returns an object.

import { cleanHours, DAYS, SCHEMA_DAYS } from "./hours";
import { safeHttpUrl } from "./format";
import type { HubCategory, HubListing } from "./types";

// The most specific schema.org type for a primary category; LocalBusiness otherwise.
const CATEGORY_TYPES: Record<string, string> = {
  plumbing: "Plumber",
  electrical: "Electrician",
  hvac: "HVACBusiness",
  contractors: "GeneralContractor",
  cleaning: "HomeAndConstructionBusiness",
  landscaping: "HomeAndConstructionBusiness",
  auto: "AutoRepair",
  "professional-services": "ProfessionalService",
  "food-drink": "FoodEstablishment",
  retail: "Store",
};

export function schemaType(categories: Pick<HubCategory, "slug">[]): string {
  for (const c of categories) if (CATEGORY_TYPES[c.slug]) return CATEGORY_TYPES[c.slug];
  return "LocalBusiness";
}

export function localBusinessJsonLd(
  listing: HubListing,
  categories: Pick<HubCategory, "slug">[],
  pageUrl: string,
): Record<string, unknown> {
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": schemaType(categories),
    "@id": `${pageUrl}#business`,
    name: listing.business_name,
    url: pageUrl,
  };
  const description = listing.tagline || listing.about;
  if (description) data.description = description.slice(0, 500);
  if (listing.phone) data.telephone = listing.phone;

  const images = [listing.hero_url, listing.logo_url].map(safeHttpUrl).filter((u): u is string => !!u);
  if (images.length) data.image = images;
  const logo = safeHttpUrl(listing.logo_url);
  if (logo) data.logo = logo;

  if (listing.city || listing.region || (listing.show_address && listing.street)) {
    const address: Record<string, string> = { "@type": "PostalAddress", addressCountry: "US" };
    if (listing.show_address && listing.street) address.streetAddress = listing.street;
    if (listing.city) address.addressLocality = listing.city;
    if (listing.region) address.addressRegion = listing.region;
    if (listing.show_address && listing.postal_code) address.postalCode = listing.postal_code;
    data.address = address;
  }
  if (listing.service_area.length) {
    data.areaServed = listing.service_area.map((name) => ({ "@type": "Place", name }));
  }

  const hours = cleanHours(listing.hours);
  const spec = DAYS.flatMap((d) =>
    (hours[d] ?? []).map(([opens, closes]) => ({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: `https://schema.org/${SCHEMA_DAYS[d]}`,
      opens,
      closes,
    })),
  );
  if (spec.length) data.openingHoursSpecification = spec;

  const sameAs = [listing.website_url, ...Object.values(listing.socials ?? {})]
    .map((u) => safeHttpUrl(typeof u === "string" ? u : null))
    .filter((u): u is string => !!u);
  if (sameAs.length) data.sameAs = Array.from(new Set(sameAs));

  return data;
}

export function breadcrumbJsonLd(items: { name: string; url: string }[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: it.url })),
  };
}

/** Serialises JSON-LD for a <script> tag; "<" is escaped so content can't close the tag. */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
