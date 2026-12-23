// Paid upgrades of an existing Hub listing (pure, unit tested). The server side is upgradeServer.ts.

import { planById, type Billing, type PlanId } from "./getListed";
import type { HubTier } from "./types";

export const UPGRADE_PLANS: readonly PlanId[] = ["page", "plus", "pro"];
const RANK: Record<HubTier, number> = { listing: 0, microsite: 1, pro: 2 };
const PLAN_TIER: Record<PlanId, HubTier> = { listing: "listing", page: "microsite", plus: "microsite", pro: "pro" };

export function parseUpgrade(raw: unknown): { ok: true; value: { plan: PlanId; billing: Billing } } | { ok: false; error: string } {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const plan = typeof b.plan === "string" ? planById(b.plan) : undefined;
  if (!plan || !UPGRADE_PLANS.includes(plan.id)) return { ok: false, error: "Choose Hub Page, Hub Plus or Hub Pro." };
  const billing: Billing = b.billing === "yearly" && plan.yearly !== null ? "yearly" : "monthly";
  return { ok: true, value: { plan: plan.id, billing } };
}

/** Only an actual step up counts as an upgrade (Page and Plus share the microsite tier; Plus adds modules, so it's allowed from Page). */
export function isStepUp(current: HubTier, plan: PlanId): boolean {
  return RANK[PLAN_TIER[plan]] > RANK[current] || (current === "microsite" && plan === "plus");
}

/** Open = an upgrade or paid plan is already under way for this listing. */
export const OPEN_SIGNUP: readonly string[] = ["enquiry", "approved", "active", "canceling"];
