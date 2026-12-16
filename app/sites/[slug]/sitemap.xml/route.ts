import { getListing } from "@/lib/hub/data";
import { siteOrigin } from "@/lib/hub/sites";
import { can } from "@/lib/hub/tiers";

// Served as /sitemap.xml on a microsite's own address. One page per site.
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const listing = await getListing((await params).slug);
  if (!listing?.subdomain || !can(listing, "microsite") || listing.is_sample) return new Response("Not found", { status: 404 });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${siteOrigin(
    listing.subdomain,
  )}</loc><lastmod>${listing.updated_at.slice(0, 10)}</lastmod></url>\n</urlset>\n`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, s-maxage=3600" } });
}
