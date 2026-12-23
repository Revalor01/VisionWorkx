import { NextRequest, NextResponse } from "next/server";
import { requireOwner } from "@/lib/modules/ownerApi";
import { submitForReview } from "@/lib/hub/reviewServer";

// Revalor Hub: the owner submits their published listing for Revalor's review.
// POST /api/workspace/<slug>/hub/submit (owners only). Nothing goes public here.
export async function POST(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const auth = await requireOwner((await props.params).slug);
  if ("error" in auth) return auth.error;
  const r = await submitForReview(auth.workspace);
  if (!r.ok) return NextResponse.json({ error: r.error, gaps: r.gaps }, { status: r.status });
  return NextResponse.json({ ok: true });
}
