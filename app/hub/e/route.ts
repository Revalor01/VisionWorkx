import { createHash } from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { modulesConfigured, modulesServiceClient } from "@/lib/modules/supabase";
import { isBot, isListingEvent, parseClientEvent } from "@/lib/hub/events";
import { recordHubEvent } from "@/lib/hub/eventsServer";

// Revalor Hub usage beacon: POST /e on the Hub host (/hub/e on the app host), sent by
// HubTracker (fetch with keepalive). No cookies and nothing personal is stored (see
// lib/hub/events.ts). Always answers 204 so it tells a caller nothing.

const done = () => new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export async function POST(req: NextRequest) {
  if (!modulesConfigured()) return done();
  if (req.headers.get("x-revalor-qa")) return done(); // the QA suite's own visits
  if (isBot(req.headers.get("user-agent"))) return done();
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) return done();

  let raw: unknown;
  try {
    const text = await req.text();
    if (text.length > 500) return done();
    raw = JSON.parse(text);
  } catch {
    return done();
  }
  const e = parseClientEvent(raw);
  if (!e) return done();

  const db = modulesServiceClient();
  // Rate limit per visitor address (hashed, never stored with the event).
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const salt = process.env.MODULES_SUPABASE_SERVICE_ROLE_KEY?.slice(-24) ?? "vw";
  const key = createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
  const { data: allowed } = await db.rpc("vw_rate_check", { p_key: `hubev:${key}`, max_hits: 120, window_seconds: 600 });
  if (allowed === false) return done();

  let workspaceId: string | null = null;
  if (isListingEvent(e.event)) {
    const { data } = await db.from("vw_hub_listings").select("workspace_id").eq("slug", e.slug).eq("status", "active").maybeSingle();
    if (!data) return done(); // only live listings count
    workspaceId = data.workspace_id as string;
  }
  await recordHubEvent(e.event, { workspaceId, source: e.source });
  return done();
}
