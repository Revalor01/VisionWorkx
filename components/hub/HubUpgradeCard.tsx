"use client";

import { useState } from "react";

// Owner asks to move their existing Hub listing to a paid plan. Nothing is charged here:
// Revalor approves it and emails a payment link, where the owner sees the Terms and the exact
// total before paying. Prices come from lib/hub/getListed.ts (the same list as /pricing).

export interface UpgradeOption { id: string; name: string; blurb: string; monthly: number; yearly: number | null; setup: number }
interface Props {
  slug: string;
  options: UpgradeOption[];
  /** An upgrade already under way: "enquiry" (waiting for Revalor) or "approved" (payment link emailed). */
  pending: { plan: string; status: "enquiry" | "approved" } | null;
  pricingUrl: string;
}

const usd = (n: number) => "$" + Math.round(n).toLocaleString("en-US");

export default function HubUpgradeCard({ slug, options, pending, pricingUrl }: Props) {
  const [plan, setPlan] = useState(options[0]?.id ?? "");
  const [billing, setBilling] = useState<"monthly" | "yearly">("monthly");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sent, setSent] = useState<{ plan: string; status: "enquiry" | "approved" } | null>(pending);

  if (sent) {
    const name = options.find((o) => o.id === sent.plan)?.name ?? "your new plan";
    return (
      <section className="mb-6 rounded-xl border border-gray-200 bg-white p-5" data-testid="hub-upgrade-pending">
        <h2 className="text-lg font-bold text-navy-dark">Upgrade to {name}</h2>
        <p className="mt-1 text-gray-600">
          {sent.status === "approved"
            ? "We've emailed you a secure payment link. Your plan changes as soon as you complete it; nothing is charged until then."
            : "Thanks, we've got your request. We'll email you a secure payment link, usually within one business day. Nothing is charged until you complete it."}
        </p>
      </section>
    );
  }
  if (!options.length) return null;
  const o = options.find((x) => x.id === plan)!;

  async function send() {
    setBusy(true);
    setErr("");
    const res = await fetch(`/api/workspace/${slug}/hub/upgrade`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan, billing }) });
    const j = await res.json().catch(() => null);
    setBusy(false);
    if (res.ok) setSent({ plan, status: "enquiry" });
    else setErr(j?.error ?? "Couldn't send that. Please try again.");
  }

  return (
    <section id="hub-upgrade" className="mb-6 rounded-xl border border-gray-200 bg-white p-5" data-testid="hub-upgrade">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold text-navy-dark">Upgrade your listing</h2>
        <span className="flex gap-3 text-sm font-semibold">
          <a href={`/workspace/${slug}/hub/help#upgrades`} className="text-navy underline">How upgrading works</a>
          <a href={pricingUrl} target="_blank" rel="noreferrer" className="text-navy underline">Compare plans</a>
        </span>
      </div>
      <p className="mt-1 text-sm text-gray-600">Keep this listing and everything on it, and add a website, booking and more.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Plan">
        {options.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={plan === p.id}
            onClick={() => setPlan(p.id)}
            className={`min-h-[44px] rounded-lg border p-3 text-left ${plan === p.id ? "border-navy ring-2 ring-navy/30" : "border-gray-200"}`}
          >
            <span className="block font-semibold text-navy-dark">{p.name}</span>
            <span className="block text-sm text-gray-600">{usd(p.monthly)}/month</span>
            <span className="mt-1 block text-xs text-gray-500">{p.blurb}</span>
          </button>
        ))}
      </div>
      <fieldset className="mt-4 flex flex-wrap gap-4 text-sm">
        <legend className="sr-only">Billing</legend>
        <label className="flex min-h-[44px] items-center gap-2"><input type="radio" name="hub-upgrade-billing" checked={billing === "monthly"} onChange={() => setBilling("monthly")} /> Monthly: {usd(o.monthly)}/month{o.setup ? ` + ${usd(o.setup)} one-time setup` : ""}</label>
        {o.yearly !== null ? (
          <label className="flex min-h-[44px] items-center gap-2"><input type="radio" name="hub-upgrade-billing" checked={billing === "yearly"} onChange={() => setBilling("yearly")} /> Yearly: {usd(o.yearly)}/year{o.setup ? ", setup waived" : ""}</label>
        ) : null}
      </fieldset>
      <p className="mt-3 text-sm text-gray-600">
        Nothing is charged now. We&apos;ll email you a secure payment link, where you&apos;ll see the Terms and the exact total before you pay.
      </p>
      {err ? <p className="mt-2 text-sm text-red-700" role="alert">{err}</p> : null}
      <button type="button" onClick={send} disabled={busy} className="mt-3 min-h-[44px] rounded-lg bg-navy-dark px-5 font-semibold text-white disabled:opacity-60">
        {busy ? "Sending…" : "Request upgrade"}
      </button>
    </section>
  );
}
