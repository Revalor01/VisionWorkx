import { NextRequest, NextResponse } from "next/server";
import { requireOwner } from "@/lib/modules/ownerApi";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { validateDraft } from "@/lib/hub/editor";
import { cleanupMedia, loadEditorState } from "@/lib/hub/editorServer";

// Revalor Hub editor: save (PUT) or throw away (DELETE) the owner's unpublished draft.
// Drafts are server-only (RLS, no policies); ownership is checked here first.

export async function PUT(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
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
  const { data, error } = await modulesServiceClient()
    .from("vw_hub_drafts")
    .upsert({ workspace_id: auth.workspace.id, data: result.draft, updated_by: auth.user.id, updated_at: new Date().toISOString() })
    .select("updated_at")
    .single();
  if (error) return NextResponse.json({ error: "Couldn't save your draft. Please try again." }, { status: 500 });
  return NextResponse.json({ ok: true, draft: result.draft, updatedAt: data.updated_at });
}

export async function DELETE(_req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const auth = await requireOwner((await props.params).slug);
  if ("error" in auth) return auth.error;
  const state = await loadEditorState(auth.workspace.id);
  if (!state) return NextResponse.json({ error: "This workspace isn't in the Hub yet." }, { status: 404 });
  const { error } = await modulesServiceClient().from("vw_hub_drafts").delete().eq("workspace_id", auth.workspace.id);
  if (error) return NextResponse.json({ error: "Couldn't discard the draft. Please try again." }, { status: 500 });
  await cleanupMedia(state.ctx, [state.live]).catch(() => 0);
  return NextResponse.json({ ok: true, live: state.live });
}
