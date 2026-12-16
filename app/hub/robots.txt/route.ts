import { hubOrigin } from "@/lib/hub/host";
import { robotsTxt } from "@/lib/hub/sitemap";

// Served as /robots.txt on the Hub host (middleware rewrite).
export function GET() {
  return new Response(robotsTxt(hubOrigin()), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, s-maxage=86400" },
  });
}
