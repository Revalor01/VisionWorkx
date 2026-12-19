import type { NextRequest } from "next/server";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { bad, hubAdminGate, ok } from "@/lib/hub/adminServer";
import { payUrl, SIGNUP_COLUMNS, type SignupRow } from "@/lib/hub/signupServer";

// Hub admin API: signups (enquiries and paying customers).
// GET /api/admin/hub/signups?status=enquiry|approved|active|canceling|ended|refunded|declined
const STATUSES = ["enquiry", "approved", "active", "canceling", "ended", "refunded", "declined"];

export async function GET(req: NextRequest) {
  const denied = await hubAdminGate(req);
  if (denied) return denied;
  let q = modulesServiceClient().from("vw_hub_signups").select(SIGNUP_COLUMNS).order("created_at", { ascending: false });
  const status = req.nextUrl.searchParams.get("status");
  if (status) {
    if (!STATUSES.includes(status)) return bad(`status must be one of ${STATUSES.join(", ")}.`);
    q = q.eq("status", status);
  }
  const { data, error } = await q.limit(500);
  if (error) return bad("Couldn't load signups.", 500);
  const signups = ((data ?? []) as unknown as SignupRow[]).map(({ pay_token, ...s }) => ({ ...s, pay_url: pay_token && s.status === "approved" ? payUrl(pay_token) : null }));
  return ok({ signups });
}
