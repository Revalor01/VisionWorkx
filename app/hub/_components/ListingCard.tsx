/* eslint-disable @next/next/no-img-element -- listing images are arbitrary https URLs the owner supplies */
import Link from "next/link";
import { bandColor, monogram, pageDesign } from "@/lib/hub/design";
import { directionsHref, displayAddress, safeHttpUrl, telHref } from "@/lib/hub/format";
import { can } from "@/lib/hub/tiers";
import type { HubListingWithCategories } from "@/lib/hub/types";
import { SampleBadge, VeteranBadge } from "./Badges";

/** A business card for the home, category and search pages: band, badges, logo or monogram, Call and Directions. */
export default function ListingCard({
  listing,
  href,
  highlight,
}: {
  listing: HubListingWithCategories;
  href: string;
  highlight?: string;
}) {
  const where = displayAddress({ ...listing, show_address: false });
  const primary = listing.categories[0];
  const hero = safeHttpUrl(listing.hero_url);
  const logo = safeHttpUrl(listing.logo_url);
  const tel = can(listing, "click_actions") ? telHref(listing.phone) : null;
  const directions = can(listing, "click_actions") ? directionsHref(listing) : null;
  const band = bandColor(pageDesign(listing.template_key));
  return (
    <article
      className="hub-card"
      data-testid="hub-listing-card"
      data-hub-listing={listing.slug}
      data-hub-source="card"
      data-hub-website={safeHttpUrl(listing.website_url) ?? ""}
    >
      <div
        className="hub-card-band"
        style={{ backgroundColor: band, backgroundImage: hero ? `linear-gradient(rgba(11,31,75,.35), rgba(11,31,75,.35)), url("${hero}")` : undefined }}
      >
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {highlight && <span className="hub-badge hub-badge-white">{highlight}</span>}
          {listing.is_sample && <SampleBadge />}
        </div>
        {listing.veteran_owned && <VeteranBadge small />}
        <span className="hub-card-mono" aria-hidden={logo ? undefined : true}>
          {logo ? <img src={logo} alt={`${listing.business_name} logo`} loading="lazy" /> : monogram(listing.business_name)}
        </span>
      </div>
      <div className="hub-card-body">
        <h3>
          <Link href={href}>{listing.business_name}</Link>
        </h3>
        {listing.tagline && <p className="hub-card-desc">{listing.tagline}</p>}
        <p className="hub-card-meta">
          {primary && <span>{primary.name}</span>}
          {where && <span>{primary ? "· " : ""}{where}</span>}
        </p>
        <div className="hub-card-actions">
          {tel ? (
            <a href={tel} className="call" aria-label={`Call ${listing.business_name}`}>
              Call
            </a>
          ) : (
            <Link href={href} className="view">
              View
            </Link>
          )}
          {directions && (
            <a href={directions} className="dir" target="_blank" rel="noopener noreferrer" aria-label={`Directions to ${listing.business_name}`}>
              Directions
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
