import { NextRequest, NextResponse } from "next/server";
import { createServerClient, createServiceClient } from "@/lib/supabase";
import { isAdmin } from "@/lib/social/authGuard";
import { generateLinkedInLesson } from "@/lib/social/linkedinLessonGenerator";
import { coveredTopics, nextLessonNumber } from "@/lib/social/linkedinLessons";

export const runtime = "nodejs";
export const maxDuration = 60;

// Personal "AI in Practice" lesson series. GET lists them (newest first) for
// the panel; POST generates the next lesson. Admin only. These never touch
// linkedin_posts or the company-page feed.

export async function GET() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!isAdmin(user)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const service = createServiceClient();
  const { data, error } = await service
    .from("vw_linkedin_lessons")
    .select("*")
    .order("lesson_number", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ lessons: data ?? [] });
}

export async function POST(req: NextRequest) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!isAdmin(user)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { topic?: string };
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const topic = typeof body.topic === "string" && body.topic.trim() ? body.topic.slice(0, 500) : undefined;

  const service = createServiceClient();
  // Read the series so far to number the new one and avoid repeating techniques.
  const { data: existing, error: readError } = await service
    .from("vw_linkedin_lessons")
    .select("lesson_number, topic, hook");
  if (readError) return NextResponse.json({ error: readError.message }, { status: 500 });

  const lessonNumber = nextLessonNumber(existing ?? []);
  const covered = coveredTopics(existing ?? []);

  try {
    const lesson = await generateLinkedInLesson({ lessonNumber, covered, topic });
    const { data: inserted, error } = await service
      .from("vw_linkedin_lessons")
      .insert({ lesson_number: lessonNumber, topic: lesson.topic || null, hook: lesson.hook, caption: lesson.caption, hashtags: lesson.hashtags })
      .select("*")
      .single();
    if (error || !inserted) return NextResponse.json({ error: error?.message ?? "insert failed" }, { status: 500 });
    return NextResponse.json({ lesson: inserted }, { status: 201 });
  } catch (err) {
    console.error("[social/linkedin/lessons] generate failed:", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
