// Revalor Hub copy that is still an open decision in the build brief (launch niche and
// tagline). Change it here; nothing else hard-codes it.

export const HUB_NAME = "Revalor Hub";
export const HUB_TAGLINE = "Find trusted local businesses near you.";
export const HUB_DESCRIPTION =
  "Revalor Hub is a directory of local businesses — browse by category, search by service or town, and call or get directions in one tap. Veteran-owned businesses are marked.";
/** Where "Get your business listed" goes until self-serve signup exists (Phase 3). */
export const HUB_GET_LISTED_URL = "https://revalorllc.com";

/** IANA time zone used to work out "Open now" (listings don't store one; the Hub launches in Delaware). */
export const HUB_TIME_ZONE = "America/New_York";
/** The pill above the home page headline. Change when the Hub covers more than Delaware. */
export const HUB_REGION_LINE = "Serving communities across Delaware";

// Hub 2.0 (free-first signup). Home hero copy for business owners and consumers.
export const HUB_HERO_HEADLINE = "Your business deserves to be discovered.";
export const HUB_HERO_SUB = "Help local customers find your business, explore your services, and contact you directly.";
/** Where every "Get Listed FREE" button goes: the free self-serve signup. Paid plans still go through /get-listed. */
export const HUB_JOIN_PATH = "/join";

/** Owners sign in on the VisionWorkx workspace login (Hub hosts share no cookies with it). */
export function hubSignInUrl(appUrl: string | undefined = process.env.NEXT_PUBLIC_APP_URL): string {
  return `${(appUrl ?? "https://vision-workx.vercel.app").replace(/\/$/, "")}/workspace/login`;
}
