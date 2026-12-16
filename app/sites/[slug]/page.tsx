import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getListing, getSections } from "@/lib/hub/data";
import { localBusinessJsonLd } from "@/lib/hub/jsonld";
import { sectionsFor } from "@/lib/hub/sections";
import { siteOrigin } from "@/lib/hub/sites";
import { orderSections, templateFor, themeFor } from "@/lib/hub/templates";
import { can } from "@/lib/hub/tiers";
import { safeHttpUrl, displayAddress } from "@/lib/hub/format";
import JsonLd from "../../hub/_components/JsonLd";
import Microsite from "../_components/Microsite";

type Props = { params: Promise<{ slug: string }> };

/** Only active Microsite/Pro listings with an address get a site (RLS already hides inactive ones). */
const siteListing = async (slug: string) => {
  const listing = await getListing(slug);
  return listing && listing.subdomain && can(listing, "microsite") ? listing : null;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const listing = await siteListing((await params).slug);
  if (!listing) notFound();
  const origin = siteOrigin(listing.subdomain!);
  const where = displayAddress({ ...listing, show_address: false });
  const title = [listing.business_name, listing.categories[0]?.name, where].filter(Boolean).join(" · ");
  const description = (listing.tagline || listing.about || listing.business_name).slice(0, 160);
  const image = safeHttpUrl(listing.hero_url) ?? safeHttpUrl(listing.logo_url);
  return {
    metadataBase: new URL(origin),
    title: { absolute: title },
    description,
    alternates: { canonical: origin },
    openGraph: { title, description, url: origin, siteName: listing.business_name, type: "website", images: image ? [{ url: image }] : [] },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, images: image ? [image] : [] },
    robots: listing.is_sample ? { index: false, follow: true } : undefined,
  };
}

export default async function MicrositePage({ params }: Props) {
  const listing = await siteListing((await params).slug);
  if (!listing) notFound();
  const template = templateFor(listing.template_key);
  const theme = themeFor(template, listing.theme);
  const sections = orderSections(template, sectionsFor(listing.tier, await getSections(listing.workspace_id)));
  return (
    <>
      <JsonLd data={localBusinessJsonLd(listing, listing.categories, siteOrigin(listing.subdomain!))} />
      <Microsite listing={listing} sections={sections} template={template} theme={theme} />
    </>
  );
}
