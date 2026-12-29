"use server";

import { createHash } from "crypto";
import { headers } from "next/headers";
import { modulesConfigured, modulesServiceClient } from "@/lib/modules/supabase";
import { enquiryEmail, isFreeOnly, parseEnquiry, planById } from "@/lib/hub/getListed";
import { clientIp, recordAcceptance } from "@/lib/hub/acceptanceServer";
import { hubUrl } from "@/lib/hub/host";
import { createSignup } from "@/lib/hub/signupServer";
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION } from "@/lib/hub/legal";
import { checkAcceptance, confirmationEmail, orderFacts } from "@/lib/hub/terms";
import { recordHubEvent } from "@/lib/hub/eventsServer";
import { isQaEmail } from "@/lib/modules/testWorkspaces";

// Get listed enquiry. A server action (not an /api route) so it works on the Hub host,
// where every path is rewritten under /hub. The enquiry itself is emailed to the Revalor team
// (a failed send is reported to the visitor). The things stored are the proof that the
// customer agreed to the Terms and the signup record Revalor approves from: if either can't be written, nothing is sent.

const TEAM_EMAIL = "admin@revalorllc.com";
export type EnquiryResult = { ok: true } | { ok: false; error: string };

export async function submitEnquiry(raw: unknown): Promise<EnquiryResult> {
  const body = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  // Honeypot: pretend success so bots learn nothing.
  if (typeof body.company_url === "string" && body.company_url.trim()) return { ok: true };

  const parsed = parseEnquiry(raw);
  if (!parsed.ok) return parsed;
  const e = parsed.value;
  if (isFreeOnly(e.plan, e.addon)) return { ok: false, error: "The free listing has its own quick signup: use Get Listed FREE." };

  // Clickwrap: the box must be ticked and the version current. Checked on the server, never trusted from the page.
  const accepted = checkAcceptance(raw);
  if (!accepted.ok) return accepted;

  const h = await headers();
  if (modulesConfigured()) {
    const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
    const salt = process.env.MODULES_SUPABASE_SERVICE_ROLE_KEY?.slice(-24) ?? "vw";
    const ipKey = createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
    try {
      const db = modulesServiceClient();
      const [perIp, perEmail, all] = await Promise.all([
        db.rpc("vw_rate_check", { p_key: `hubenq:ip:${ipKey}`, max_hits: 5, window_seconds: 3600 }),
        db.rpc("vw_rate_check", { p_key: `hubenq:email:${e.email}`, max_hits: 3, window_seconds: 3600 }),
        db.rpc("vw_rate_check", { p_key: "hubenq:all", max_hits: 60, window_seconds: 3600 }),
      ]);
      if (perIp.data === false || perEmail.data === false || all.data === false) {
        return { ok: false, error: "Too many attempts. Please try again in an hour." };
      }
    } catch {
      // Rate limiting is best effort; don't block a real enquiry on it.
    }
  }

  // Proof of agreement first. No row, no signup.
  const acceptedAt = new Date();
  try {
    if (!modulesConfigured()) throw new Error("modules database not configured");
    const acceptanceId = await recordAcceptance({ email: e.email, tier: e.plan, billing: e.billing, addon: e.addon, ip: clientIp(h.get("x-forwarded-for")), userAgent: h.get("user-agent"), now: acceptedAt });
    // The approval queue (Revalor reviews it, then sends the payment link).
    await createSignup({ name: e.name, business: e.business, email: e.email, phone: e.phone, tier: e.plan, billing: e.billing, addon: e.addon, ready: e.ready, acceptanceId });
  } catch (err) {
    console.error("[hub/get-listed] acceptance", err instanceof Error ? err.message : err);
    return { ok: false, error: "We couldn’t record your agreement just now, so nothing was sent. Please try again, or email admin@revalorllc.com." };
  }

  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, error: "We couldn’t send that right now. Please email admin@revalorllc.com instead." };
  const mail = enquiryEmail(e);
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "Revalor Hub <hub@notify.revalorllc.com>",
        to: [TEAM_EMAIL],
        reply_to: e.email,
        subject: mail.subject,
        text: mail.text,
      }),
    });
    if (!res.ok) {
      console.error("[hub/get-listed] Resend", res.status);
      return { ok: false, error: "We couldn’t send that right now. Please try again, or email admin@revalorllc.com." };
    }
  } catch {
    return { ok: false, error: "We couldn’t send that right now. Please try again, or email admin@revalorllc.com." };
  }
  // A paid plan chosen: the upgrade journey has started (the free plan has its own signup at /join).
  if (e.plan !== "listing" && !isQaEmail(e.email)) await recordHubEvent("hub_upgrade_started", { source: e.plan });
  // Receipt for the customer (best effort: the agreement is already recorded and the team has the enquiry).
  try {
    const plan = planById(e.plan)!;
    const receipt = confirmationEmail({
      name: e.name,
      plan,
      facts: orderFacts(plan, e.billing, acceptedAt),
      acceptedAt,
      termsVersion: CURRENT_TERMS_VERSION,
      termsUrl: hubUrl(`/terms/${CURRENT_TERMS_VERSION}`),
      privacyUrl: hubUrl(`/privacy/${CURRENT_PRIVACY_VERSION}`),
    });
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: "Revalor Hub <hub@notify.revalorllc.com>", to: [e.email], reply_to: "info@revalorllc.com", subject: receipt.subject, text: receipt.text }),
    });
  } catch (err) {
    console.error("[hub/get-listed] receipt", err instanceof Error ? err.message : err);
  }
  return { ok: true };
}
