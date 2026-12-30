import { modulesServiceClient } from "./supabase";
import { currentPeriod, limitsFor, monthStartIso, PLAN_PRICE, type ModulePlan } from "./plans";

// Server-side usage lookups + the once-per-month limit warning emails.

export async function submissionsThisMonth(workspaceId: string): Promise<number> {
  const { count } = await modulesServiceClient()
    .from("vw_submissions")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .gte("created_at", monthStartIso());
  return count ?? 0;
}

export async function storageBytes(workspaceId: string): Promise<number> {
  const { data } = await modulesServiceClient().rpc("vw_workspace_storage_bytes", { p_workspace: workspaceId });
  return typeof data === "number" ? data : Number(data ?? 0);
}

/** Sum of per-conversation `cost_usd`, treating null/missing as 0. Pure, for testing. */
export function sumCostUsd(rows: { cost_usd: number | null }[]): number {
  return rows.reduce((sum, r) => sum + (Number(r.cost_usd) || 0), 0);
}

/** This month's receptionist CHAT spend (USD) for a workspace, from stored per-conversation cost. */
export async function chatCostThisMonth(workspaceId: string): Promise<number> {
  const { data, error } = await modulesServiceClient()
    .from("vw_receptionist_conversations")
    .select("cost_usd")
    .eq("workspace_id", workspaceId)
    .eq("channel", "chat")
    .gte("started_at", monthStartIso());
  // This feeds the cost ceiling: an unreadable total must never count as $0.
  if (error) throw new Error(`chat cost read failed: ${error.code}`);
  return sumCostUsd((data ?? []) as { cost_usd: number | null }[]);
}

const ALERT_COPY: Record<string, (plan: string, included: number) => { subject: string; text: string }> = {
  submissions_75: (plan, n) => ({
    subject: "You've used 75% of this month's VisionWorkx submissions",
    text: `Your ${plan} plan includes ${n.toLocaleString()} submissions a month, and you've used 75% so far.\n\nNothing has stopped — your forms keep working. If you expect more this month, you can upgrade any time from your workspace's Billing page.`,
  }),
  submissions_100: (plan, n) => ({
    subject: "You've reached this month's VisionWorkx submissions",
    text: `Your ${plan} plan includes ${n.toLocaleString()} submissions a month, and you've now reached that.\n\nYour forms are still working — we'll keep saving submissions up to 50% over your plan so you don't lose any customers — but please upgrade from your workspace's Billing page to stay covered.`,
  }),
  submissions_150: (plan, n) => ({
    subject: "Your VisionWorkx forms are paused for the rest of the month",
    text: `Your ${plan} plan includes ${n.toLocaleString()} submissions a month. You're now 50% over, so your forms are showing visitors a "temporarily unavailable — please contact us directly" message.\n\nUpgrade from your workspace's Billing page and they'll start working again straight away.`,
  }),
  // AI receptionist limits (chat is a soft limit like submissions; voice is a hard stop).
  chats_75: (plan, n) => ({
    subject: "You've used 75% of this month's AI receptionist chats",
    text: `Your ${plan} plan includes ${n.toLocaleString()} AI receptionist chats a month, and you've used 75% so far.\n\nNothing has stopped — your receptionist keeps answering. If you expect more this month, you can upgrade any time from your workspace's Billing page.`,
  }),
  chats_100: (plan, n) => ({
    subject: "You've reached this month's AI receptionist chats",
    text: `Your ${plan} plan includes ${n.toLocaleString()} AI receptionist chats a month, and you've now reached that.\n\nYour receptionist is still answering — we'll keep going up to 50% over your plan — but please upgrade from your workspace's Billing page to stay covered.`,
  }),
  chats_150: (plan, n) => ({
    subject: "Your AI receptionist chat is paused for the rest of the month",
    text: `Your ${plan} plan includes ${n.toLocaleString()} AI receptionist chats a month, and you've reached this month's limit, so new visitors see "please contact us directly" instead of the chat.\n\nUpgrade from your workspace's Billing page and it starts working again straight away.`,
  }),
  voice_75: (plan, n) => ({
    subject: "You've used 75% of this month's AI receptionist phone minutes",
    text: `Your ${plan} plan includes ${n.toLocaleString()} AI receptionist phone minutes a month, and you've used 75% so far.\n\nWhen you reach 100%, calls are answered with a short "please leave a message" instead of the full receptionist until next month. Upgrade from your workspace's Billing page for more minutes.`,
  }),
  voice_100: (plan, n) => ({
    subject: "You've used all of this month's AI receptionist phone minutes",
    text: `Your ${plan} plan includes ${n.toLocaleString()} AI receptionist phone minutes a month, and you've now used them all.\n\nUntil next month, callers hear a short "please leave a message" and you'll get their details by email. Upgrade from your workspace's Billing page to turn the full receptionist back on.`,
  }),
};

/** The plan amount each alert kind talks about. */
function includedFor(kind: string, plan: string): number {
  const l = limitsFor(plan);
  if (kind.startsWith("chats_")) return l.chatsPerMonth;
  if (kind.startsWith("voice_")) return l.voiceMinutesPerMonth;
  return l.submissionsPerMonth;
}

/** Sends a limit warning to the workspace's alert email, at most once per kind per month. */
export async function sendUsageAlert(
  ws: { id: string; name: string; slug: string; plan: string; notification_email: string | null },
  kind: keyof typeof ALERT_COPY,
): Promise<void> {
  if (!ws.notification_email) return;
  const db = modulesServiceClient();
  const { error: dup } = await db.from("vw_usage_alerts").insert({ workspace_id: ws.id, period: currentPeriod(), kind });
  if (dup) return; // already sent this month (primary key)
  const plan = PLAN_PRICE[(ws.plan as ModulePlan) ?? "starter"]?.label ?? ws.plan;
  const copy = ALERT_COPY[kind](plan, includedFor(kind, ws.plan));
  const billingUrl = `https://modules.revalorllc.com/workspace/${ws.slug}/billing`;
  const key = process.env.RESEND_API_KEY;
  if (!key) return;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: "VisionWorkx <notifications@notify.revalorllc.com>",
      to: [ws.notification_email],
      subject: copy.subject,
      text: `Hi ${ws.name},\n\n${copy.text}\n\nBilling: ${billingUrl}\n\n— VisionWorkx`,
    }),
  });
  if (!res.ok) console.error("[usage-alert] send failed:", res.status);
}

/**
 * Internal, operator-facing alert for the chat-cost circuit-breaker. Emails the
 * ops address (OPERATOR_ALERT_EMAIL, falling back to info@revalorllc.com), at
 * most once per kind per month (shares the vw_usage_alerts dedupe). The dollar
 * figures are internal and never shown to the client.
 */
export async function sendOperatorAlert(
  ws: { id: string; name: string; slug: string; plan: string },
  kind: "chat_cost_75" | "chat_cost_100",
  costUsd: number,
  ceilingUsd: number,
): Promise<void> {
  const db = modulesServiceClient();
  const { error: dup } = await db.from("vw_usage_alerts").insert({ workspace_id: ws.id, period: currentPeriod(), kind });
  if (dup) return; // already sent this month (primary key)
  const key = process.env.RESEND_API_KEY;
  if (!key) return;
  const to = process.env.OPERATOR_ALERT_EMAIL ?? "info@revalorllc.com";
  const paused = kind === "chat_cost_100";
  const subject = paused
    ? `[VisionWorkx] Chat PAUSED on cost — ${ws.name} (${ws.plan})`
    : `[VisionWorkx] Chat cost at 75% of ceiling — ${ws.name} (${ws.plan})`;
  const text = `Workspace: ${ws.name} (${ws.slug}), ${ws.plan} plan.\nMonth-to-date receptionist chat spend: $${costUsd.toFixed(2)} of a $${ceilingUsd.toFixed(2)} ceiling (40% of plan price).\n\n${paused ? "Receptionist chat is now PAUSED for this workspace for the rest of the month (visitors see the contact-us fallback)." : "Heads-up only — chat is still running."}\n\nWorkspace: https://modules.revalorllc.com/workspace/${ws.slug}`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: "VisionWorkx <notifications@notify.revalorllc.com>", to: [to], subject, text }),
  });
  if (!res.ok) console.error("[operator-alert] send failed:", res.status);
}
