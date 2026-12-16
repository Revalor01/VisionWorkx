import { getSitemapEntries } from "@/lib/hub/data";
import { hubOrigin } from "@/lib/hub/host";
import { sitemapXml } from "@/lib/hub/sitemap";

// Served as /sitemap.xml on the Hub host (middleware rewrite). Read at request time
// so a build never depends on the database; cached at the edge for an hour.
export const dynamic = "force-dynamic";

export async function GET() {
  const { listings, categories } = await getSitemapEntries();
  return new Response(sitemapXml(hubOrigin(), listings, categories), {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" },
  });
}
