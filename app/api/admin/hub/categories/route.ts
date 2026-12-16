import type { NextRequest } from "next/server";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { bad, hubAdminGate, ok } from "@/lib/hub/adminServer";

// Hub admin API — see HUB_ADMIN_API.md. GET /api/admin/hub/categories
export async function GET(req: NextRequest) {
  const denied = await hubAdminGate(req);
  if (denied) return denied;
  const { data, error } = await modulesServiceClient().from("vw_hub_categories").select("id, slug, name, description, position, active").order("position");
  if (error) return bad("Couldn't load categories.", 500);
  return ok({ categories: data ?? [] });
}
