import { HUB_TIME_ZONE } from "@/lib/hub/config";
import { breadcrumbJsonLd, localBusinessJsonLd } from "@/lib/hub/jsonld";
import { profileModel } from "@/lib/hub/profileModel";
import type { ParsedSection } from "@/lib/hub/sections";
import type { HubListingWithCategories } from "@/lib/hub/types";
import "../hub.css";
import JsonLd from "./JsonLd";
import Bold from "./profile/Bold";
import Classic from "./profile/Classic";
import Professional from "./profile/Professional";
import Showcase from "./profile/Showcase";

/**
 * The Hub profile page body. One of four designs, chosen from the listing's template
 * (trades → Bold, professional → Professional, food_retail → Showcase, anything else → Classic).
 * Also used by the client editor's preview (preview = no JSON-LD).
 */
export default function Profile({
  listing,
  sections,
  href,
  preview = false,
}: {
  listing: HubListingWithCategories;
  sections: ParsedSection[];
  href: (path: string) => string;
  preview?: boolean;
}) {
  const m = profileModel(listing, sections, new Date(), HUB_TIME_ZONE);
  const props = { listing, m, href };
  return (
    <article className="hub-root" data-design={m.design}>
      {!preview && <JsonLd data={localBusinessJsonLd(listing, listing.categories, m.url)} />}
      {!preview && <JsonLd data={breadcrumbJsonLd(m.crumbs)} />}
      {m.design === "bold" && <Bold {...props} />}
      {m.design === "showcase" && <Showcase {...props} />}
      {m.design === "professional" && <Professional {...props} />}
      {m.design === "classic" && <Classic {...props} />}
    </article>
  );
}
