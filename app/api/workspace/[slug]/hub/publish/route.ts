import { NextRequest, NextResponse } from "next/server";
import { requireOwner } from "@/lib/modules/ownerApi";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { validateDraft } from "@/lib/hub/editor";
import { cleanupMedia, loadEditorState } from "@/lib/hub/editorServer";

// Revalor Hub editor: publish. The body is the owner's current draft; it is checked
// again here, then copied into the live listing, sections and categories in one
// database step (vw_hub_publish, service role only), which also clears the draft.
export async function POST(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const auth = await requireOwner((await props.params).slug);
  if ("error" in auth) return auth.error;
  const state = await loadEditorState(auth.workspace.id);
  if (!state) return NextResponse.json({ error: "This workspace isn't in the Hub yet." }, { status: 404 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  if (JSON.stringify(body).length > 200_000) return NextResponse.json({ error: "That's too much content." }, { status: 413 });
  const result = validateDraft(body, state.ctx);
  if (!result.ok) return NextResponse.json({ error: result.errors[0], errors: result.errors }, { status: 400 });
  const { error } = await modulesServiceClient().rpc("vw_hub_publish", { p_workspace: auth.workspace.id, p_data: result.draft });
  if (error) return NextResponse.json({ error: "Couldn't publish. Please try again." }, { status: 500 });
  await cleanupMedia(state.ctx, [result.draft]).catch(() => 0);
  return NextResponse.json({ ok: true, live: result.draft });
}
