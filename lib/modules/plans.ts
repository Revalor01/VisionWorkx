// VisionWorkx plans (no free tier; 14-day Starter trial via Stripe).
// Single source of truth for caps — enforced in the submit/upload/draft/module
// routes. Email caps are mirrored in revalor-automation/lib/vw/limits.mjs.

export const PLANS = ["starter", "growth", "pro"] as const;
export type ModulePlan = (typeof PLANS)[number];

export interface PlanLimits {
  modules: number;
  submissionsPerMonth: number; // included; soft limit up to SUBMISSION_HARD_FACTOR
  emailsPerMonth: number; // automation sends (confirmation + alert = 2 per submission)
  storageBytes: number;
  aiDraftsPerMonth: number;
  chatsPerMonth: number; // AI receptionist chat conversations; soft limit up to SUBMISSION_HARD_FACTOR
  voiceMinutesPerMonth: number; // AI receptionist phone minutes; hard stop at 100% (real per-minute cost)
}

const GB = 1024 ** 3;
export const PLAN_LIMITS: Record<ModulePlan, PlanLimits> = {
  starter: { modules: 3, submissionsPerMonth: 500, emailsPerMonth: 1_000, storageBytes: 1 * GB, aiDraftsPerMonth: 50, chatsPerMonth: 300, voiceMinutesPerMonth: 60 },
  growth: { modules: 8, submissionsPerMonth: 2_500, emailsPerMonth: 5_000, storageBytes: 2 * GB, aiDraftsPerMonth: 150, chatsPerMonth: 1_500, voiceMinutesPerMonth: 300 },
  pro: { modules: 20, submissionsPerMonth: 10_000, emailsPerMonth: 20_000, storageBytes: 10 * GB, aiDraftsPerMonth: 500, chatsPerMonth: 5_000, voiceMinutesPerMonth: 500 },
};

export const PLAN_PRICE: Record<ModulePlan, { monthly: number; annual: number; label: string }> = {
  starter: { monthly: 49, annual: 470, label: "Starter" },
  growth: { monthly: 129, annual: 1_238, label: "Growth" },
  pro: { monthly: 299, annual: 2_870, label: "Pro" },
};

export const TRIAL_DAYS = 14;
/** Submissions keep saving up to this multiple of the included amount; beyond it the form pauses. */
export const SUBMISSION_HARD_FACTOR = 1.5;

export function limitsFor(plan: string | null | undefined): PlanLimits {
  return PLAN_LIMITS[(PLANS as readonly string[]).includes(plan ?? "") ? (plan as ModulePlan) : "starter"];
}

export type BillingStatus = "none" | "trialing" | "active" | "past_due" | "canceled" | "comped";

/** Can this workspace's forms run? past_due keeps working while Stripe retries the card. */
export function billingAllowsService(status: string | null | undefined): boolean {
  return status === "trialing" || status === "active" || status === "past_due" || status === "comped";
}

export type SubmissionGate =
  | { allow: true; alert: null | "submissions_75" | "submissions_100" }
  | { allow: false; alert: "submissions_150" };

/**
 * Soft limit: `countBefore` = this month's submissions before this one.
 * Warn at 75% and 100% of included; keep accepting up to 150%; then pause.
 */
export function gateSubmission(countBefore: number, included: number): SubmissionGate {
  const hard = Math.floor(included * SUBMISSION_HARD_FACTOR);
  if (countBefore >= hard) return { allow: false, alert: "submissions_150" };
  const after = countBefore + 1;
  if (after === included) return { allow: true, alert: "submissions_100" };
  if (after === Math.ceil(included * 0.75)) return { allow: true, alert: "submissions_75" };
  return { allow: true, alert: null };
}

export type ChatGate =
  | { allow: true; alert: null | "chats_75" | "chats_100" }
  | { allow: false; alert: "chats_150" };

/** Same soft limit as submissions, for new receptionist chat conversations (`countBefore` = this month's chats before this one). */
export function gateChat(countBefore: number, included: number): ChatGate {
  const g = gateSubmission(countBefore, included);
  if (!g.allow) return { allow: false, alert: "chats_150" };
  return { allow: true, alert: g.alert === "submissions_75" ? "chats_75" : g.alert === "submissions_100" ? "chats_100" : null };
}

/**
 * Voice is a hard cap (every minute costs real money): true while the
 * workspace is under its included minutes. `secondsUsed` = this month so far.
 */
export function voiceAllowed(secondsUsed: number, includedMinutes: number): boolean {
  return includedMinutes > 0 && secondsUsed < includedMinutes * 60;
}

/** Which voice alert (if any) crossing from `before` to `after` seconds should send. */
export function voiceAlert(beforeSeconds: number, afterSeconds: number, includedMinutes: number): null | "voice_75" | "voice_100" {
  const cap = includedMinutes * 60;
  if (cap <= 0) return null;
  if (beforeSeconds < cap && afterSeconds >= cap) return "voice_100";
  if (beforeSeconds < cap * 0.75 && afterSeconds >= cap * 0.75) return "voice_75";
  return null;
}

// AI cost circuit-breaker (internal, operator-facing). Receptionist chat is the
// one variable, visitor-driven, per-workspace-attributable AI spend, so we gate
// its month-to-date dollar cost against a fraction of the plan's monthly price:
// alert the operator at COST_ALERT_FRACTION of the ceiling, pause at the ceiling.
export const COST_CEILING_FRACTION = 0.4; // of the plan's monthly list price
export const COST_ALERT_FRACTION = 0.75; // of the ceiling

/** Monthly chat-cost ceiling in USD = 40% of the plan's monthly list price (unknown plan → Starter; never 0). */
export function chatCostCeilingUsd(plan: string | null | undefined): number {
  const resolved: ModulePlan = (PLANS as readonly string[]).includes(plan ?? "") ? (plan as ModulePlan) : "starter";
  return PLAN_PRICE[resolved].monthly * COST_CEILING_FRACTION;
}

export type ChatCostGate =
  | { allow: true; alert: null | "chat_cost_75" }
  | { allow: false; alert: "chat_cost_100" };

/** `costBeforeUsd` = this month's chat spend so far. Pause at the ceiling; alert once at 75% of it. */
export function gateChatCost(costBeforeUsd: number, ceilingUsd: number): ChatCostGate {
  if (costBeforeUsd >= ceilingUsd) return { allow: false, alert: "chat_cost_100" };
  if (costBeforeUsd >= ceilingUsd * COST_ALERT_FRACTION) return { allow: true, alert: "chat_cost_75" };
  return { allow: true, alert: null };
}

export type NewChatDecision =
  | { action: "paused"; ownerNudge: true; operatorAlert: "chat_cost_100" | null }
  | { action: "allow"; countAlert: null | "chats_75" | "chats_100"; operatorAlert: "chat_cost_75" | null };

/**
 * Whether to start a NEW chat, combining the count soft-limit and the cost
 * circuit-breaker. Either one over → the same `paused` outcome for the visitor;
 * a cost pause additionally raises the operator alert. The owner always gets the
 * upgrade nudge on a pause.
 */
export function decideNewChat(input: { chatCountBefore: number; includedChats: number; chatCostBefore: number; costCeiling: number }): NewChatDecision {
  const count = gateChat(input.chatCountBefore, input.includedChats);
  const cost = gateChatCost(input.chatCostBefore, input.costCeiling);
  if (!count.allow || !cost.allow) {
    return { action: "paused", ownerNudge: true, operatorAlert: cost.allow ? null : "chat_cost_100" };
  }
  return { action: "allow", countAlert: count.alert, operatorAlert: cost.alert };
}

export function currentPeriod(d = new Date()): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthStartIso(d = new Date()): string {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}
