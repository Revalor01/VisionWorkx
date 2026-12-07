import Link from "next/link";
import { safeNextPathWithin } from "@/lib/safeRedirect";

// Landing page for emailed sign-in / reset links (lib/modules/authLinks.ts). It asks
// for one click before using the one-time token, so email security scanners that
// open links automatically can't use it up first.

export const metadata = { title: "Sign in — VisionWorkx workspace", robots: { index: false } };

export default async function VerifyPage(props: { searchParams: Promise<{ token_hash?: string; kind?: string; next?: string }> }) {
  const { token_hash, kind, next } = await props.searchParams;
  const reset = kind === "reset";
  const ok = typeof token_hash === "string" && token_hash.length > 0 && token_hash.length <= 200;
  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-500">VisionWorkx</p>
        <h1 className="mt-1 mb-4 text-2xl font-bold text-navy-dark">{reset ? "Reset your password" : "Sign in to your workspace"}</h1>
        {ok ? (
          <form method="post" action="/api/workspace/auth/verify">
            <input type="hidden" name="token_hash" value={token_hash} />
            <input type="hidden" name="kind" value={reset ? "reset" : "sign_in"} />
            <input type="hidden" name="next" value={safeNextPathWithin(next, "/workspace")} />
            <button type="submit" className="w-full rounded-xl bg-navy-dark py-3 font-semibold text-white hover:bg-navy">
              {reset ? "Continue to choose a password" : "Continue to my workspace"}
            </button>
          </form>
        ) : (
          <p role="alert" className="text-gray-700">
            This link is incomplete. <Link href="/workspace/login" className="font-semibold text-navy hover:underline">Request a new one</Link>.
          </p>
        )}
      </div>
    </main>
  );
}
