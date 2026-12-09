import { NextRequest, NextResponse } from "next/server";
import { createServerClient, createServiceClient } from "@/lib/supabase";
import { isAdmin } from "@/lib/social/authGuard";

const MIN_LEAD_MS = 10 * 60_000;
const MAX_AHEAD_MS = 120 * 86_400_000;

// Move a not-yet-posted post to another day/time (drag on the calendar). Owner only. Only the time changes:
// status, text and media stay as they are, and a post that has already gone out can't be moved.
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!isAdmin(user)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { scheduledAt?: unknown } | null;
  const at = typeof body?.scheduledAt === "string" ? new Date(body.scheduledAt) : null;
  if (!at || Number.isNaN(at.getTime())) return NextResponse.json({ error: "scheduledAt must be a date and time" }, { status: 400 });
  const now = Date.now();
  if (at.getTime() < now + MIN_LEAD_MS) return NextResponse.json({ error: "Pick a time at least 10 minutes from now." }, { status: 400 });
  if (at.getTime() > now + MAX_AHEAD_MS) return NextResponse.json({ error: "That's more than 120 days away." }, { status: 400 });

  const service = createServiceClient();
  const { data, error } = await service
    .from("social_content")
    .update({ scheduled_at: at.toISOString(), updated_at: new Date().toISOString() })
    .eq("id", params.id)
    .in("status", ["draft", "approved", "scheduled"])
    .select("id, scheduled_at")
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "That post can't be moved (it was already posted, or it wasn't found)." }, { status: 409 });
  return NextResponse.json({ ok: true, scheduledAt: data.scheduled_at });
}
