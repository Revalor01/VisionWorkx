import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getListing, getSections } from "@/lib/hub/data";
import { HUB_NAME } from "@/lib/hub/config";
import { displayAddress, safeHttpUrl } from "@/lib/hub/format";
import { hubUrl } from "@/lib/hub/host";
import { hubLinker } from "@/lib/hub/request";
import { sectionsFor } from "@/lib/hub/sections";
import Profile from "../../_components/Profile";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const listing = await getListing((await params).slug);
  if (!listing) notFound();
  const where = displayAddress({ ...listing, show_address: false });
  const title = [listing.business_name, listing.categories[0]?.name, where].filter(Boolean).join(" · ");
  const description = (listing.tagline || listing.about || `${listing.business_name} on ${HUB_NAME}.`).slice(0, 160);
  const url = hubUrl(`/b/${listing.slug}`);
  const image = safeHttpUrl(listing.hero_url) ?? safeHttpUrl(listing.logo_url);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "profile", images: image ? [{ url: image }] : [] },
    // Sample listings demonstrate the Hub; they aren't real businesses, so keep them out of search engines.
    robots: listing.is_sample ? { index: false, follow: true } : undefined,
  };
}

export default async function HubProfilePage({ params }: Props) {
  const slug = (await params).slug;
  const [listing, href] = await Promise.all([getListing(slug), hubLinker()]);
  if (!listing) notFound();
  const sections = sectionsFor(listing.tier, await getSections(listing.workspace_id));

  return <Profile listing={listing} sections={sections} href={href} />;
}
