import { NextRequest, NextResponse } from "next/server";
import { modulesConfigured, modulesServiceClient } from "@/lib/modules/supabase";
import { ipHash } from "@/lib/modules/http";
import { sendAuthEmail, type AuthEmailKind } from "@/lib/modules/authLinks";

// POST { email, kind: "sign_in" | "reset", next? } → emails a link that works in any
// browser (lib/modules/authLinks.ts). Always answers the same way whether or not the
// email has an account, so it can't be used to find out who has one.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DONE = { ok: true, message: "If that email has a workspace, we've sent it a link. Check your inbox (and spam)." };

export async function POST(req: NextRequest) {
  if (!modulesConfigured()) return NextResponse.json({ error: "Workspaces aren't available yet." }, { status: 503 });
  let body: { email?: unknown; kind?: unknown; next?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const kind: AuthEmailKind = body.kind === "reset" ? "reset" : "sign_in";
  const next = typeof body.next === "string" ? body.next : "/workspace";
  if (!EMAIL_RE.test(email) || email.length > 254) return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });

  const db = modulesServiceClient();
  const [perIp, perEmail] = await Promise.all([
    db.rpc("vw_rate_check", { p_key: `authmail:ip:${ipHash(req)}`, max_hits: 10, window_seconds: 3600 }),
    db.rpc("vw_rate_check", { p_key: `authmail:email:${email}`, max_hits: 5, window_seconds: 3600 }),
  ]);
  if (perIp.data === false || perEmail.data === false) {
    return NextResponse.json({ error: "Too many emails asked for. Please try again in an hour." }, { status: 429 });
  }

  const result = await sendAuthEmail(kind, email, req.nextUrl.origin, next);
  if (result === "failed") return NextResponse.json({ error: "We couldn't send the email just now. Please try again in a minute." }, { status: 502 });
  return NextResponse.json(DONE);
}
