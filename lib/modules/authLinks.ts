// Sign-in and password-reset emails for workspace owners, sent by VisionWorkx itself.
//
// Supabase's own magic links use PKCE: they only work in the browser that asked for
// them, so a link opened on a phone, in another browser or another Chrome profile
// fails. Instead we ask the Auth admin API for the link's token (generateLink, which
// sends nothing), email our own link through Resend, and verify the token on the
// server (/workspace/auth/verify → /api/workspace/auth/verify), which works anywhere.
// Both kinds use a "recovery" token: unlike "magiclink", generating one never CREATES
// an account for an unknown email, and verifying it signs the owner in just the same.
// Our own `kind` parameter decides where they land afterwards.
// The verify page asks for a click before using the token, so email scanners that
// prefetch links can't use up the one-time token. Server-only.

import { modulesServiceClient } from "./supabase";
import { isQaEmail } from "./testWorkspaces";
import { safeNextPathWithin } from "@/lib/safeRedirect";

export type AuthEmailKind = "sign_in" | "reset";

export function verifyUrl(origin: string, kind: AuthEmailKind, tokenHash: string, next: string): string {
  const u = new URL("/workspace/auth/verify", origin);
  u.searchParams.set("token_hash", tokenHash);
  u.searchParams.set("kind", kind);
  u.searchParams.set("next", kind === "reset" ? "/workspace/auth/set-password" : safeNextPathWithin(next, "/workspace"));
  return u.toString();
}

export function authEmailText(kind: AuthEmailKind, link: string): { subject: string; text: string } {
  if (kind === "reset") {
    return {
      subject: "Reset your VisionWorkx password",
      text: [
        "Someone (hopefully you) asked to reset the password for your VisionWorkx workspace.",
        "",
        "Choose a new password here:",
        link,
        "",
        "The link works once, in any browser, and expires in an hour. If you didn't ask for this, you can ignore this email: your password hasn't changed.",
        "",
        "— VisionWorkx by Revalor",
      ].join("\n"),
    };
  }
  return {
    subject: "Your VisionWorkx sign-in link",
    text: [
      "Here's your link to sign in to your VisionWorkx workspace:",
      link,
      "",
      "It works once, in any browser, and expires in an hour. Tip: once you're in, set a password in Settings so you can sign in without a link next time.",
      "",
      "If you didn't ask for this, you can ignore this email.",
      "",
      "— VisionWorkx by Revalor",
    ].join("\n"),
  };
}

/**
 * Emails a sign-in or reset link if the address has an account. Returns what happened
 * for logging only: callers must answer the visitor the same way either way, so the
 * form never reveals whether an email has an account.
 */
export async function sendAuthEmail(kind: AuthEmailKind, email: string, origin: string, next = "/workspace"): Promise<"sent" | "no_account" | "skipped" | "failed"> {
  const db = modulesServiceClient();
  const { data, error } = await db.auth.admin.generateLink({ type: "recovery", email });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) {
    if (error && !/not.?found|no user|does not exist/i.test(error.message)) console.error(`[auth-email] generateLink ${kind} failed:`, error.status, error.code);
    return "no_account";
  }
  if (isQaEmail(email)) return "skipped"; // QA accounts never get real email
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.error("[auth-email] RESEND_API_KEY is not set; no sign-in email sent");
    return "failed";
  }
  const { subject, text } = authEmailText(kind, verifyUrl(origin, kind, tokenHash, next));
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: "VisionWorkx <notifications@notify.revalorllc.com>", to: [email], subject, text }),
  });
  if (!res.ok) {
    console.error(`[auth-email] ${kind} email failed:`, res.status);
    return "failed";
  }
  return "sent";
}
