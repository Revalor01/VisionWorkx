import { NextRequest, NextResponse } from "next/server";
import { createServerClient, createServiceClient } from "@/lib/supabase";
import { isAdmin } from "@/lib/social/authGuard";
import type { Database, LinkedInLessonStatus } from "@/lib/database.types";

type LessonUpdate = Database["public"]["Tables"]["vw_linkedin_lessons"]["Update"];

const VALID_STATUSES: LinkedInLessonStatus[] = ["draft", "posted"];

// Edit a lesson's text, or mark it posted; or delete it. Admin only.
export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!isAdmin(user)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { hook?: string; caption?: string; hashtags?: string[]; status?: LinkedInLessonStatus };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const update: LessonUpdate = { updated_at: new Date().toISOString() };
  if (body.hook !== undefined) update.hook = body.hook;
  if (body.caption !== undefined) update.caption = body.caption;
  if (body.hashtags !== undefined) update.hashtags = body.hashtags;
  if (body.status !== undefined) {
    if (!VALID_STATUSES.includes(body.status)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    update.status = body.status;
    update.posted_at = body.status === "posted" ? new Date().toISOString() : null;
  }

  const service = createServiceClient();
  const { data, error } = await service.from("vw_linkedin_lessons").update(update).eq("id", id).select("*").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Lesson not found" }, { status: 404 });
  return NextResponse.json({ lesson: data });
}

export async function DELETE(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!isAdmin(user)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const service = createServiceClient();
  const { error } = await service.from("vw_linkedin_lessons").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
