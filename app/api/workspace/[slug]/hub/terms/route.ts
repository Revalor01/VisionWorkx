import { NextRequest, NextResponse } from "next/server";
import { requireOwner } from "@/lib/modules/ownerApi";
import { clientIp, latestAcceptedTermsVersion, reacceptanceRequired, recordAcceptance } from "@/lib/hub/acceptanceServer";
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION } from "@/lib/hub/legal";
import { getSignupForWorkspace } from "@/lib/hub/signupServer";

// Re-acceptance of the Hub Terms for the signed-in workspace owner.
//   GET  -> { required, acceptedVersion, currentVersion }: whether the blocking prompt should show.
//   POST { version } -> records a new append-only acceptance row (source "reacceptance") for the
//   CURRENT version. The browser sends only the version it saw; the plan, price and checkbox wording
//   saved with the row come from the server, never from the request.
const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET(_req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const auth = await requireOwner((await props.params).slug);
  if ("error" in auth) return auth.error;
  const s = await getSignupForWorkspace(auth.workspace.id);
  if (!s) return NextResponse.json({ error: "No Hub plan on this workspace." }, { status: 404, ...noStore });
  const accepted = await latestAcceptedTermsVersion(s.email);
  return NextResponse.json(
    { required: reacceptanceRequired(s.status, accepted), acceptedVersion: accepted, currentVersion: CURRENT_TERMS_VERSION },
    noStore,
  );
}

export async function POST(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const auth = await requireOwner((await props.params).slug);
  if ("error" in auth) return auth.error;
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) return NextResponse.json({ error: "Forbidden" }, { status: 403, ...noStore });
  let body: { version?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400, ...noStore });
  }
  if (body.version !== CURRENT_TERMS_VERSION) {
    return NextResponse.json({ error: "The Terms have been updated. Please reload and read the current version.", currentVersion: CURRENT_TERMS_VERSION }, { status: 409, ...noStore });
  }
  const s = await getSignupForWorkspace(auth.workspace.id);
  if (!s) return NextResponse.json({ error: "No Hub plan on this workspace." }, { status: 404, ...noStore });
  const accepted = await latestAcceptedTermsVersion(s.email);
  if (!reacceptanceRequired(s.status, accepted)) return NextResponse.json({ ok: true, already: true }, noStore);
  try {
    await recordAcceptance({
      email: s.email,
      tier: s.tier,
      billing: s.billing,
      ip: clientIp(req.headers.get("x-forwarded-for")),
      userAgent: req.headers.get("user-agent"),
      source: "reacceptance",
      customerId: s.workspace_id,
    });
  } catch (err) {
    console.error("[hub/terms] reacceptance", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "We couldn't save that. Please try again." }, { status: 500, ...noStore });
  }
  return NextResponse.json({ ok: true, version: CURRENT_TERMS_VERSION, privacyVersion: CURRENT_PRIVACY_VERSION }, noStore);
}
