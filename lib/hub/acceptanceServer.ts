import { createHash } from "crypto";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { planById, type Billing, type PlanId } from "./getListed";
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION, legalText, needsReacceptance } from "./legal";
import { CHECKBOX_TEXT, FREE_CHECKBOX_TEXT, orderFacts } from "./terms";

// Proof of agreement. One append-only row per acceptance (table vw_hub_terms_acceptances: the
// database refuses UPDATE, DELETE and TRUNCATE). Server only: uses the service role.

export type AcceptanceSource = "signup" | "reacceptance" | "upgrade";

export const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

export interface AcceptanceInput {
  email: string;
  tier: PlanId;
  billing: Billing;
  ip: string | null;
  userAgent: string | null;
  source?: AcceptanceSource;
  /** VisionWorkx add-on chosen with the plan; a paid one on the free listing means the paid wording. */
  addon?: string;
  customerId?: string | null;
  now?: Date;
}

/** The row exactly as it is stored (every field filled; nothing here comes from the browser except email, plan and billing). */
export function acceptanceRow(i: AcceptanceInput) {
  const plan = planById(i.tier);
  if (!plan) throw new Error("Unknown plan");
  const text = legalText("terms", CURRENT_TERMS_VERSION);
  if (!text) throw new Error("Current Terms version is missing");
  const now = i.now ?? new Date();
  const f = orderFacts(plan, i.billing, now);
  return {
    customer_id: i.customerId ?? null,
    email: i.email,
    terms_version: CURRENT_TERMS_VERSION,
    terms_hash: sha256(text),
    privacy_version: CURRENT_PRIVACY_VERSION,
    accepted_at: now.toISOString(),
    ip_address: i.ip,
    user_agent: i.userAgent ? i.userAgent.slice(0, 500) : null,
    tier: f.tier,
    billing_period: f.paid ? f.billing : "none",
    price_shown: f.price,
    setup_fee_shown: f.setupFee,
    minimum_term_months: f.minimumTermMonths,
    minimum_term_ends: f.minimumTermEnds,
    refund_window_hours: f.refundWindowHours,
    checkbox_text: plan.id === "listing" && (i.addon ?? "none") === "none" ? FREE_CHECKBOX_TEXT : CHECKBOX_TEXT,
    source: i.source ?? "signup",
  };
}

/** Inserts the row and returns its id. Throws when it can't be written, so the caller fails the whole signup. */
export async function recordAcceptance(i: AcceptanceInput): Promise<string> {
  const row = acceptanceRow(i);
  const { data, error } = await modulesServiceClient().from("vw_hub_terms_acceptances").insert(row).select("id").single();
  if (error || !data) throw new Error(`terms acceptance not saved: ${error?.message ?? "no row returned"}`);
  return data.id as string;
}

/** First usable address from x-forwarded-for; null when it isn't an IP (the column is inet). */
export function clientIp(forwarded: string | null): string | null {
  const first = (forwarded ?? "").split(",")[0].trim();
  return /^[0-9a-fA-F:.]{3,45}$/.test(first) && (first.includes(".") || first.includes(":")) ? first : null;
}

/** Escapes LIKE wildcards so an email is matched literally (case-insensitively). */
export const likeEmail = (email: string) => email.trim().replace(/[\\%_]/g, (c) => `\\${c}`);

/** The Terms version in this customer's most recent acceptance, or null when they have none. */
export async function latestAcceptedTermsVersion(email: string): Promise<string | null> {
  const { data, error } = await modulesServiceClient()
    .from("vw_hub_terms_acceptances")
    .select("terms_version")
    .ilike("email", likeEmail(email))
    .order("accepted_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`terms acceptance lookup failed: ${error.message}`);
  return (data?.terms_version as string | undefined) ?? null;
}

/** Whether an active Hub customer has to accept the current Terms. Pure. */
export function reacceptanceRequired(status: string, latestVersion: string | null): boolean {
  return status === "active" && needsReacceptance(latestVersion);
}
