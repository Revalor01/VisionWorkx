import { modulesServiceClient } from "@/lib/modules/supabase";
import { likeEmail, sha256 } from "./acceptanceServer";
import { planById } from "./getListed";
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION, legalText } from "./legal";
import { getSignup, type SignupRow } from "./signupServer";
import { orderFacts, orderSummary } from "./terms";

// The evidence bundle for a card dispute: who agreed to which Terms, when, from where, what they were
// shown, and proof the stored text is the text they agreed to. Read-only. No card data and no secrets:
// Stripe ids are included (they are references, not credentials).

export interface AcceptanceRow {
  id: string;
  customer_id: string | null;
  email: string;
  terms_version: string;
  terms_hash: string;
  privacy_version: string;
  accepted_at: string;
  ip_address: string | null;
  user_agent: string | null;
  tier: string;
  billing_period: string;
  price_shown: number;
  setup_fee_shown: number;
  minimum_term_months: number;
  minimum_term_ends: string | null;
  refund_window_hours: number;
  checkbox_text: string;
  source: string;
}

export interface RecordAcceptance extends AcceptanceRow {
  /** SHA-256 of the Terms text we hold for that version equals the hash saved when they agreed. */
  terms_text_matches_hash: boolean | null;
  order_summary: { label: string; value: string }[] | null;
}

export interface AcceptanceRecord {
  generated_at: string;
  note: string;
  signup: Omit<SignupRow, "pay_token">;
  acceptances: RecordAcceptance[];
  documents: { terms: Record<string, string>; privacy: Record<string, string> };
  current_versions: { terms: string; privacy: string };
}

const NOTE =
  "Each acceptance is one append-only database row (the database refuses edits and deletes). terms_text_matches_hash shows whether the Terms text on file for that version is byte-for-byte the text whose hash was saved when the customer agreed.";

/** Builds the bundle from rows already loaded. Pure, so it can be tested without a database. */
export function assembleRecord(signup: SignupRow, rows: AcceptanceRow[], now = new Date()): AcceptanceRecord {
  const { pay_token: _payToken, ...safeSignup } = signup;
  void _payToken;
  const mine = rows.filter((r) => r.email.trim().toLowerCase() === signup.email.trim().toLowerCase());
  const ordered = [...mine].sort((a, b) => a.accepted_at.localeCompare(b.accepted_at));
  const terms: Record<string, string> = {};
  const privacy: Record<string, string> = {};
  const acceptances = ordered.map((r): RecordAcceptance => {
    const t = legalText("terms", r.terms_version);
    const p = legalText("privacy", r.privacy_version);
    if (t) terms[r.terms_version] = t;
    if (p) privacy[r.privacy_version] = p;
    const plan = planById(r.tier as never);
    const billing = r.billing_period === "yearly" ? "yearly" : "monthly";
    return {
      ...r,
      terms_text_matches_hash: t === null ? null : sha256(t) === r.terms_hash,
      order_summary: plan ? orderSummary(plan, orderFacts(plan, billing, new Date(r.accepted_at))).lines : null,
    };
  });
  return {
    generated_at: now.toISOString(),
    note: NOTE,
    signup: safeSignup,
    acceptances,
    documents: { terms, privacy },
    current_versions: { terms: CURRENT_TERMS_VERSION, privacy: CURRENT_PRIVACY_VERSION },
  };
}

/** Loads one signup and every acceptance for that customer's email, or null when there is no such signup. */
export async function buildAcceptanceRecord(signupId: string): Promise<AcceptanceRecord | null> {
  const signup = await getSignup(signupId);
  if (!signup) return null;
  const { data, error } = await modulesServiceClient()
    .from("vw_hub_terms_acceptances")
    .select("id, customer_id, email, terms_version, terms_hash, privacy_version, accepted_at, ip_address, user_agent, tier, billing_period, price_shown, setup_fee_shown, minimum_term_months, minimum_term_ends, refund_window_hours, checkbox_text, source")
    .ilike("email", likeEmail(signup.email))
    .order("accepted_at", { ascending: true });
  if (error) throw new Error(`acceptance lookup failed: ${error.message}`);
  return assembleRecord(signup, (data ?? []) as AcceptanceRow[]);
}

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** A printable page (Save as PDF from the browser) for attaching to a Stripe dispute. */
export function renderRecordHtml(rec: AcceptanceRecord): string {
  const s = rec.signup;
  const kv = (rows: [string, unknown][]) =>
    `<table>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v ?? "—")}</td></tr>`).join("")}</table>`;
  const acc = rec.acceptances
    .map((a, i) => {
      const ok = a.terms_text_matches_hash;
      return `<section><h3>Acceptance ${i + 1} of ${rec.acceptances.length} (${esc(a.source)})</h3>${kv([
        ["Agreed at (UTC)", a.accepted_at],
        ["Email", a.email],
        ["Terms version", a.terms_version],
        ["Terms text matches saved hash", ok === null ? "Text for this version not on file" : ok ? "Yes" : "NO - investigate"],
        ["Terms SHA-256 saved at acceptance", a.terms_hash],
        ["Privacy version", a.privacy_version],
        ["IP address", a.ip_address],
        ["Browser", a.user_agent],
        ["Plan", `${a.tier} (${a.billing_period})`],
        ["Price shown", `$${a.price_shown}`],
        ["Setup fee shown", `$${a.setup_fee_shown}`],
        ["Minimum term (months)", a.minimum_term_months],
        ["Minimum term ends", a.minimum_term_ends],
        ["Refund window (hours)", a.refund_window_hours],
        ["Checkbox wording they agreed to", a.checkbox_text],
      ])}${a.order_summary ? `<p class="small">Order summary as presented:</p>${kv(a.order_summary.map((l) => [l.label, l.value]))}` : ""}</section>`;
    })
    .join("");
  const docs = (kind: string, m: Record<string, string>) =>
    Object.entries(m)
      .map(([v, t]) => `<section class="doc"><h3>${esc(kind)} - version ${esc(v)}</h3><pre>${esc(t)}</pre></section>`)
      .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Acceptance record - ${esc(s.business)}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;max-width:860px;margin:24px auto;padding:0 16px;color:#111}h1{font-size:22px}h2{font-size:17px;margin-top:28px;border-bottom:1px solid #ccc}h3{font-size:15px}table{border-collapse:collapse;width:100%;margin:8px 0}th{text-align:left;width:34%;vertical-align:top;padding:3px 8px 3px 0;color:#444}td{padding:3px 0;word-break:break-word}.small{color:#555;font-size:12px}pre{white-space:pre-wrap;font:12px/1.45 ui-monospace,monospace}section{break-inside:avoid-page}.doc{break-inside:auto;page-break-before:always}</style></head><body>
<h1>Revalor Hub - terms acceptance record</h1>
<p class="small">Generated ${esc(rec.generated_at)}. ${esc(rec.note)}</p>
<h2>Customer and plan</h2>${kv([
    ["Business", s.business], ["Name", s.name], ["Email", s.email], ["Phone", s.phone], ["Plan", `${s.tier} (${s.billing})`], ["Status", s.status],
    ["Signed up", s.signup_at ?? s.created_at], ["Build started", s.build_started_at], ["Minimum term ends", s.minimum_term_ends],
    ["Cancel requested", s.cancel_requested_at], ["Plan ends", s.ends_at], ["Stripe customer", s.stripe_customer_id], ["Stripe subscription", s.stripe_subscription_id],
  ])}
<h2>Acceptances (${rec.acceptances.length})</h2>${acc || "<p>No acceptance rows were found for this email.</p>"}
<h2>Charges and refunds</h2>${s.charge_log?.length ? kv(s.charge_log.map((c, i) => [`${i + 1}. ${c.at}`, `${c.type}: $${(c.amount_cents / 100).toFixed(2)}${c.stripe_id ? ` (${c.stripe_id})` : ""}${c.note ? ` - ${c.note}` : ""}`])) : "<p>None recorded.</p>"}
<h2>Documents as agreed</h2>${docs("Terms of Service", rec.documents.terms)}${docs("Privacy Policy", rec.documents.privacy)}
</body></html>`;
}
