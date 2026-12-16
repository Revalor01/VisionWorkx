import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireOwner } from "@/lib/modules/ownerApi";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { HUB_MEDIA_BUCKET, MEDIA_MAX_BYTES, MEDIA_TYPES, mediaPrefix } from "@/lib/hub/editor";
import { loadEditorState } from "@/lib/hub/editorServer";

const MAX_FILES = 200;
/** Upload links per business per 24 hours (each link is good for ~2 hours). */
const MAX_LINKS_PER_DAY = 100;

// Revalor Hub editor: a one-time upload link for one photo, always inside the owner's
// own folder (<workspace id>/<random>.<ext>). The bucket itself enforces type and size;
// the photo only appears anywhere once the owner saves/publishes a draft using it.
export async function POST(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const auth = await requireOwner((await props.params).slug);
  if ("error" in auth) return auth.error;
  let b: { type?: unknown; size?: unknown };
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const ext = typeof b.type === "string" ? MEDIA_TYPES[b.type] : undefined;
  if (!ext) return NextResponse.json({ error: "Photos must be JPG, PNG or WebP." }, { status: 400 });
  const size = Number(b.size);
  if (!Number.isFinite(size) || size <= 0 || size > MEDIA_MAX_BYTES) {
    return NextResponse.json({ error: "Photos must be 5 MB or smaller." }, { status: 400 });
  }
  if (!(await loadEditorState(auth.workspace.id))) {
    return NextResponse.json({ error: "This workspace isn't in the Hub yet." }, { status: 404 });
  }
  const db = modulesServiceClient();
  const { data: existing } = await db.storage.from(HUB_MEDIA_BUCKET).list(auth.workspace.id, { limit: MAX_FILES + 1 });
  if ((existing?.length ?? 0) >= MAX_FILES) {
    return NextResponse.json({ error: "You've reached the photo limit. Publish or discard your draft to clear unused photos." }, { status: 429 });
  }
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count: recent } = await db
    .from("vw_hub_upload_links")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", auth.workspace.id)
    .gte("created_at", since);
  if ((recent ?? 0) >= MAX_LINKS_PER_DAY) {
    return NextResponse.json({ error: "That's a lot of photos for one day. Please try again tomorrow." }, { status: 429 });
  }
  const logged = await db.from("vw_hub_upload_links").insert({ workspace_id: auth.workspace.id });
  if (logged.error) return NextResponse.json({ error: "Couldn't start the upload. Please try again." }, { status: 500 });
  const path = `${auth.workspace.id}/${randomUUID()}.${ext}`;
  const { data, error } = await db.storage.from(HUB_MEDIA_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ error: "Couldn't start the upload. Please try again." }, { status: 500 });
  const base = process.env.NEXT_PUBLIC_MODULES_SUPABASE_URL ?? process.env.MODULES_SUPABASE_URL ?? "";
  return NextResponse.json({ path, token: data.token, publicUrl: `${mediaPrefix(base)}${path}` });
}
