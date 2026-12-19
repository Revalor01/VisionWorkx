"use client";

import { useState } from "react";

interface Preview { kind: string; charge: number; message: string }
interface Props {
  tierLabel: string;
  billing: "monthly" | "yearly";
  status: string;
  endsAt: string | null;
  initial: Preview | null;
  slug: string;
}

/** The plan card at the top of the Hub tab: status and an online Cancel button that shows the exact amount first. */
export default function HubPlanPanel({ tierLabel, billing, status, endsAt, initial, slug }: Props) {
  const [preview, setPreview] = useState<Preview | null>(initial);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [done, setDone] = useState(status === "canceling" || status === "ended" || status === "refunded");
  const when = endsAt ? new Date(endsAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : null;

  async function openConfirm() {
    setMsg("");
    const res = await fetch(`/api/workspace/${slug}/hub/plan`, { cache: "no-store" });
    const j = await res.json().catch(() => null);
    if (res.ok && j?.cancel) setPreview(j.cancel);
    setOpen(true);
  }

  async function cancel() {
    if (!preview) return;
    setBusy(true);
    setMsg("");
    const res = await fetch(`/api/workspace/${slug}/hub/plan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expectedCharge: preview.charge }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) {
      setDone(true);
      setOpen(false);
      setMsg(`${j.message} ${j.manualRefundNeeded ? "Your refund will be completed by our team." : "We’ve emailed you a confirmation."}`);
    } else if (j.changed) {
      setPreview({ kind: "", charge: j.changed.charge, message: j.changed.message });
      setMsg(j.error);
    } else {
      setMsg(j.error ?? "Something went wrong.");
    }
  }

  return (
    <section className="mb-6 max-w-3xl rounded-xl border border-gray-200 bg-white p-5" data-testid="hub-plan">
      <h2 className="text-lg font-bold text-navy-dark">Your plan</h2>
      <p className="mt-1 text-gray-700">
        {tierLabel}, billed {billing}.{" "}
        {status === "active" ? "Active." : status === "canceling" ? `Cancelled. Ends ${when ?? "at the end of the period"}.` : status === "refunded" ? "Cancelled and refunded." : "Ended."}
      </p>
      {msg ? <p className="mt-2 text-gray-800" role="status">{msg}</p> : null}
      {!done && !open ? (
        <button type="button" onClick={openConfirm} className="mt-3 rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50">
          Cancel plan
        </button>
      ) : null}
      {!done && open && preview ? (
        <div className="mt-3 rounded-lg bg-amber-50 p-4" data-testid="cancel-confirm">
          <p className="font-semibold text-gray-900">{preview.message}</p>
          <div className="mt-3 flex gap-3">
            <button type="button" disabled={busy} onClick={cancel} className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
              {busy ? "Cancelling…" : preview.charge > 0 ? `Confirm and pay $${preview.charge}` : "Confirm cancellation"}
            </button>
            <button type="button" disabled={busy} onClick={() => setOpen(false)} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold">
              Keep my plan
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
