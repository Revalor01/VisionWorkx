import { HUB_NAME } from "@/lib/hub/config";
import { hubUrl } from "@/lib/hub/host";

// Shown for unknown site names, paused sites and stray paths on a site's address.
export default function SiteNotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-semibold text-slate-900">There&apos;s no page here</h1>
        <p className="mt-2 text-slate-600">
          This business site may have moved or isn&apos;t live yet. You can find local businesses on {HUB_NAME}.
        </p>
        <a href={hubUrl("/")} className="mt-6 inline-block rounded-lg bg-slate-900 px-5 py-2.5 font-semibold text-white hover:bg-slate-700">
          Go to {HUB_NAME}
        </a>
      </div>
    </div>
  );
}
