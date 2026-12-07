import { NextRequest, NextResponse } from "next/server";
import { modulesConfigured, modulesServerClient } from "@/lib/modules/supabase";
import { safeNextPathWithin } from "@/lib/safeRedirect";

// The "Continue" button on /workspace/auth/verify posts here. Verifying the emailed
// token on the server sets the session cookie, so the link works in any browser.

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const tokenHash = String(form?.get("token_hash") ?? "");
  const reset = form?.get("kind") === "reset";
  const next = safeNextPathWithin(String(form?.get("next") ?? ""), "/workspace");
  const fail = NextResponse.redirect(new URL("/workspace/login?error=1", req.url), 303);
  if (!modulesConfigured() || !tokenHash || tokenHash.length > 200) return fail;

  const supabase = await modulesServerClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" }); // see lib/modules/authLinks.ts
  if (error) {
    console.warn("[auth-verify] failed:", error.status, error.code);
    return fail;
  }
  return NextResponse.redirect(new URL(reset ? "/workspace/auth/set-password" : next, req.url), 303);
}
