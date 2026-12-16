import Link from "next/link";
import { hubLinker } from "@/lib/hub/request";

export default async function HubNotFound() {
  const href = await hubLinker();
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center">
      <h1 className="text-2xl font-semibold text-navy-dark">We couldn&apos;t find that page</h1>
      <p className="mt-2 text-slate-600">The business may have moved or the link may be mistyped.</p>
      <div className="mt-6 flex justify-center gap-3">
        <Link href={href("/")} className="rounded-lg bg-navy px-5 py-2 font-semibold text-white hover:bg-navy-dark">
          Go to the Hub
        </Link>
        <Link href={href("/search")} className="rounded-lg border border-navy px-5 py-2 font-semibold text-navy">
          Browse businesses
        </Link>
      </div>
    </div>
  );
}
