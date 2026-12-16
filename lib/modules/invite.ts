import type { SupabaseClient } from "@supabase/supabase-js";

// Invite someone to a workspace: emails a Supabase invite if they have no login yet,
// otherwise just adds the membership. Shared by /api/admin/modules and the Hub admin API.
export async function inviteMember(
  db: SupabaseClient,
  workspaceId: string,
  email: string,
  role: "owner" | "staff",
  redirectTo: string,
): Promise<{ ok: true; invited: boolean } | { ok: false; error: string; status: number }> {
  let userId: string | null = null;
  const inv = await db.auth.admin.inviteUserByEmail(email, { redirectTo });
  if (inv.data?.user) userId = inv.data.user.id;
  else {
    // Already has a login: find it and just add the membership.
    for (let page = 1; page <= 10 && !userId; page++) {
      const { data } = await db.auth.admin.listUsers({ page, perPage: 200 });
      const hit = data?.users.find((u) => u.email?.toLowerCase() === email);
      if (hit) userId = hit.id;
      if (!data || data.users.length < 200) break;
    }
  }
  if (!userId) return { ok: false, error: inv.error?.message ?? "Couldn't invite that email.", status: 400 };
  const { error } = await db.from("vw_workspace_members").upsert({ workspace_id: workspaceId, user_id: userId, role });
  if (error) return { ok: false, error: "Invited, but couldn't add them to the workspace.", status: 500 };
  return { ok: true, invited: !!inv.data?.user };
}
