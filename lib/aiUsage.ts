import { createServiceClient } from "@/lib/supabase";

// $/token rate table — from Anthropic's published per-model pricing.
// cost_usd is computed once at log time and stored, not recalculated from
// this table later, so a future price change doesn't rewrite history.
const RATES: Record<string, { input: number; output: number }> = {
  "claude-sonnet-4-6": { input: 3 / 1_000_000, output: 15 / 1_000_000 },
  // UNVERIFIED ESTIMATE (2026-09-13) — sized off the Haiku tier's typical
  // discount vs Sonnet (roughly 3-4x cheaper on input, 3x on output), not
  // a confirmed live price. Check the actual number on Anthropic's
  // pricing page / console before trusting the canary cost figures this
  // feeds, and correct this constant if it's off — canary generation and
  // repair now use this model (see lib/apps/canaryApps.ts) specifically
  // to cut cost, so an accurate rate here is what proves that out.
  "claude-haiku-4-5-20251001": { input: 1 / 1_000_000, output: 5 / 1_000_000 },
  "claude-haiku-4-5": { input: 1 / 1_000_000, output: 5 / 1_000_000 },
  // Anthropic list price (2026-11): $4 / $20 per MTok. Used by the Revalor Kids child-safety gate.
  "claude-opus-5-5": { input: 4 / 1_000_000, output: 20 / 1_000_000 },
};

/** Cost of one call at the rates above; null for a model not in the table. */
export function aiCostUsd(model: string, inputTokens: number, outputTokens: number): number | null {
  const rate = RATES[model];
  return rate ? inputTokens * rate.input + outputTokens * rate.output : null;
}

// One tag per direct-Anthropic-call site across the ecosystem — see each
// call site for what it does. Shared with revalor-admin's copy of this file.
export type AiUsageSource =
  | "app_generate"
  | "app_generate_plan"
  | "app_edit"
  | "app_deploy_repair"
  | "blog_content"
  | "social_classify_inbound"
  | "social_child_safety"
  | "social_content_generate"
  | "social_recap_script"
  | "social_studio_subject"
  | "linkedin_post_generate"
  | "linkedin_lesson_generate"
  | "marketing_email"
  | "mobile_push"
  | "mobile_sms"
  | "content_engine_source"
  | "outreach_group_post"
  | "try_recommend"
  | "stability_analysis"
  | "module_config"
  | "needs_analyzer_site_review"
  | "receptionist_chat"
  | "receptionist_setup";

// Fire-and-forget-shaped but awaited by callers (not detached) — a
// serverless function can be frozen/killed right after it returns, so a
// truly detached background write could get dropped.
export async function logAiUsage(params: {
  source: AiUsageSource;
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** Set for build-related calls so cost can be attributed to one app. */
  appId?: string | null;
}): Promise<void> {
  const costUsd = aiCostUsd(params.model, params.inputTokens, params.outputTokens);

  const service = createServiceClient();
  const { error } = await service.from("ai_usage_log").insert({
    source: params.source,
    model: params.model,
    input_tokens: params.inputTokens,
    output_tokens: params.outputTokens,
    cost_usd: costUsd,
    app_id: params.appId ?? null,
  });

  if (error) console.error("[aiUsage] failed to log usage:", error);
}
