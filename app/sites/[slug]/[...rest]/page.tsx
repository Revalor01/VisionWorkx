import { notFound } from "next/navigation";

// Microsites are one page: any other path on a site's address is a 404.
export default function SiteCatchAll() {
  notFound();
}
