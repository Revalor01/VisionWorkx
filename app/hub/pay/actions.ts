"use server";

import { headers } from "next/headers";
import { clientIp, recordAcceptance } from "@/lib/hub/acceptanceServer";
import { createCheckout, getSignupByToken } from "@/lib/hub/signupServer";
import { checkAcceptance } from "@/lib/hub/terms";

// Pay page: the customer re-confirms the Terms for exactly what they are about to buy, then goes to Stripe.
export type PayResult = { ok: true; url: string } | { ok: false; error: string };

export async function startPayment(token: string, raw: unknown): Promise<PayResult> {
  const accepted = checkAcceptance(raw);
  if (!accepted.ok) return accepted;
  const s = await getSignupByToken(token);
  if (!s || s.status !== "approved") return { ok: false, error: "This payment link isn’t active. Please email info@revalorllc.com." };
  const h = await headers();
  try {
    await recordAcceptance({ email: s.email, tier: s.tier, billing: s.billing, ip: clientIp(h.get("x-forwarded-for")), userAgent: h.get("user-agent") });
  } catch (err) {
    console.error("[hub/pay] acceptance", err instanceof Error ? err.message : err);
    return { ok: false, error: "We couldn’t record your agreement just now, so you haven’t been charged. Please try again." };
  }
  try {
    return await createCheckout(s);
  } catch (err) {
    console.error("[hub/pay] checkout", err instanceof Error ? err.message : err);
    return { ok: false, error: "We couldn’t start checkout. You haven’t been charged. Please try again." };
  }
}
