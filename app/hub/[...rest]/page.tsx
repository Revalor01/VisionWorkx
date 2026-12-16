import { notFound } from "next/navigation";

// Anything on the Hub host that isn't a Hub page (e.g. /admin, /login) lands here
// via the middleware rewrite and gets the Hub's own friendly 404.
export default function HubCatchAll() {
  notFound();
}
