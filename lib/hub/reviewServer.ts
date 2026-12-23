import "server-only";
// Server side of the Hub review flow (service role). Callers check access first:
// requireOwner for submitForReview, hubAdminGate for reviewTenant.

import { modulesServiceClient } from "@/lib/modules/supabase";
import { isQaEmail } from "@/lib/modules/testWorkspaces";
import { loadEditorState } from "./editorServer";
import { membersByWorkspace, type TenantRow } from "./adminData";
import { hubUrl } from "./host";
import { sendHubMail, TEAM_EMAIL } from "./mail";
import { recordHubEvent } from "./eventsServer";
import { actionAllowed, canSubmit, ownerEmail, submissionGaps, type ReviewAction, type ReviewStatus } from "./review";

const appOrigin = () => (process.env.NEXT_PUBLIC_APP_URL || "https://vision-workx.vercel.app").replace(/\/$/, "");

export interface ReviewInfo {
  review_status: ReviewStatus;
  submitted_at: string | null;
  review_note: string | null;
}

export async function loadReviewInfo(workspaceId: string): Promise<ReviewInfo | null> {
  const { data } = await modulesServiceClient().from("vw_hub_listings").select("review_status, submitted_at, review_note").eq("workspace_id", workspaceId).maybeSingle();
  return (data as ReviewInfo | null) ?? null;
}

export type SubmitResult = { ok: true } | { ok: false; error: string; status: number; gaps?: string[] };

/** Owner: send the PUBLISHED listing to Revalor for review. */
export async function submitForReview(workspace: { id: string; slug: string }): Promise<SubmitResult> {
  const db = modulesServiceClient();
  const [state, info] = await Promise.all([loadEditorState(workspace.id), loadReviewInfo(workspace.id)]);
  if (!state || !info) return { ok: false, error: "This workspace isn't in the Hub yet.", status: 404 };
  if (state.status === "active") return { ok: false, error: "Your listing is already live.", status: 409 };
  if (!canSubmit(info.review_status)) return { ok: false, error: info.review_status === "pending" ? "Your listing is already waiting for review." : "This listing can't be submitted right now.", status: 409 };
  if (state.draft) return { ok: false, error: "You have unpublished changes. Publish them first, then submit.", status: 409 };
  const gaps = submissionGaps(state.live);
  if (gaps.length) return { ok: false, error: `Please add: ${gaps.join(", ")}.`, status: 400, gaps };

  // Only moves forward from the state we checked, so a double click can't submit twice.
  const { data: moved, error } = await db
    .from("vw_hub_listings")
    .update({ review_status: "pending", submitted_at: new Date().toISOString() })
    .eq("workspace_id", workspace.id)
    .eq("review_status", info.review_status)
    .select("slug")
    .maybeSingle();
  if (error) return { ok: false, error: "Couldn't submit. Please try again.", status: 500 };
  if (!moved) return { ok: false, error: "Your listing is already waiting for review.", status: 409 };

  await recordHubEvent("hub_profile_submitted", { workspaceId: workspace.id, source: info.review_status === "needs_changes" ? "resubmit" : "first" });
  const { data: ws } = await db.from("vw_workspaces").select("is_test").eq("id", workspace.id).maybeSingle();
  if (!ws?.is_test) await sendHubMail({
    to: TEAM_EMAIL,
    subject: `Hub listing to review: ${state.live.profile.business_name}`,
    text: [
      `${state.live.profile.business_name} submitted their listing for review${info.review_status === "needs_changes" ? " again, after changes" : ""}.`, "",
      `Preview (owner sign-in needed): ${appOrigin()}/workspace/${workspace.slug}/hub`,
      `Listing slug: ${state.slug}`, "",
      "Approve or send it back from the Hub admin.",
    ].join("\n") + "\n",
  });
  return { ok: true };
}

export type ReviewResult = { ok: true; tenant: Partial<TenantRow>; emailed: number } | { ok: false; error: string; status: number };

/** Admin: approve (goes live) or send back with a note. Emails the owners. */
export async function reviewTenant(t: TenantRow, action: ReviewAction): Promise<ReviewResult> {
  if (!actionAllowed(action.action, t.review_status)) {
    return { ok: false, error: action.action === "approve" ? "This listing is already approved." : "Only listings waiting for review can be sent back.", status: 409 };
  }
  const db = modulesServiceClient();
  const now = new Date().toISOString();
  const patch =
    action.action === "approve"
      ? { review_status: "approved", reviewed_at: now, review_note: null, status: "active" }
      : { review_status: "needs_changes", reviewed_at: now, review_note: action.note };
  const { data, error } = await db
    .from("vw_hub_listings")
    .update(patch)
    .eq("workspace_id", t.workspace_id)
    .eq("review_status", t.review_status)
    .select("slug, status, review_status, reviewed_at, review_note")
    .maybeSingle();
  if (error) return { ok: false, error: "Couldn't save the review.", status: 500 };
  if (!data) return { ok: false, error: "Someone else changed this listing. Reload and try again.", status: 409 };

  const { data: ws } = await db.from("vw_workspaces").select("slug").eq("id", t.workspace_id).single();
  const owners = ((await membersByWorkspace(db, [t.workspace_id])).get(t.workspace_id) ?? [])
    .filter((m) => m.role === "owner" && m.email && !isQaEmail(m.email))
    .map((m) => m.email as string);
  const mail = ownerEmail(action.action === "approve" ? "approved" : "needs_changes", {
    business: t.business_name,
    profileUrl: hubUrl(`/b/${t.slug}`),
    editorUrl: `${appOrigin()}/workspace/${ws?.slug ?? ""}/hub`,
    note: action.action === "send_back" ? action.note : undefined,
  });
  let emailed = 0;
  for (const to of owners) if (await sendHubMail({ to, subject: mail.subject, text: mail.text })) emailed++;
  return { ok: true, tenant: data as Partial<TenantRow>, emailed };
}
