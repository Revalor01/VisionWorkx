"use server";

import { createHash } from "crypto";
import { headers } from "next/headers";
import { modulesConfigured, modulesServiceClient } from "@/lib/modules/supabase";
import { enquiryEmail, parseEnquiry } from "@/lib/hub/getListed";

// Get listed enquiry. A server action (not an /api route) so it works on the Hub host,
// where every path is rewritten under /hub. Nothing is stored: the enquiry is emailed
// to the Revalor team, so a failed send is reported to the visitor.

const TEAM_EMAIL = "admin@revalorllc.com";
export type EnquiryResult = { ok: true } | { ok: false; error: string };

export async function submitEnquiry(raw: unknown): Promise<EnquiryResult> {
  const body = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  // Honeypot: pretend success so bots learn nothing.
  if (typeof body.company_url === "string" && body.company_url.trim()) return { ok: true };

  const parsed = parseEnquiry(raw);
  if (!parsed.ok) return parsed;
  const e = parsed.value;

  if (modulesConfigured()) {
    const h = await headers();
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
  return { ok: true };
}
