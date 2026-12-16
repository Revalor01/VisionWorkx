import Link from "next/link";
import { displayAddress } from "@/lib/hub/format";
import type { HubListingWithCategories } from "@/lib/hub/types";
import { SampleBadge, VeteranBadge } from "./Badges";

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
  return (
    <Link
      href={href}
      data-testid="hub-listing-card"
      className="group flex h-full flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-navy hover:shadow-md"
    >
      <div className="flex flex-wrap items-center gap-2">
        {highlight && (
          <span className="rounded-full bg-navy px-2 py-0.5 text-xs font-medium text-white">{highlight}</span>
        )}
        {listing.veteran_owned && <VeteranBadge small />}
        {listing.is_sample && <SampleBadge />}
      </div>
      <h3 className="mt-3 text-lg font-semibold text-navy-dark group-hover:text-navy">{listing.business_name}</h3>
      {listing.tagline && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{listing.tagline}</p>}
      <div className="mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-4 text-xs text-slate-500">
        {primary && <span>{primary.name}</span>}
        {where && <span>{where}</span>}
      </div>
    </Link>
  );
}
