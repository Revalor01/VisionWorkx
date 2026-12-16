import { getListing } from "@/lib/hub/data";
import { siteOrigin } from "@/lib/hub/sites";
import { can } from "@/lib/hub/tiers";

// Served as /robots.txt on a microsite's own address (middleware rewrite).
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const listing = await getListing((await params).slug);
  const live = listing && listing.subdomain && can(listing, "microsite") && !listing.is_sample;
  const body = live
    ? `User-agent: *\nAllow: /\n\nSitemap: ${siteOrigin(listing.subdomain!)}/sitemap.xml\n`
    : "User-agent: *\nDisallow: /\n";
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, s-maxage=3600" } });
}
