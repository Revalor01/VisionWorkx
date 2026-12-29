"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface Props {
  slug: string;
  version: string;
  links: { terms: string; privacy: string; prohibited: string };
}

/**
 * Blocking prompt shown on the Hub page when the Terms changed in a way that needs a fresh "I agree"
 * (see MIN_ACCEPTED_TERMS_VERSION in lib/hub/legal). The checkbox wording is the same as at signup
 * (CHECKBOX_TEXT in lib/hub/terms.ts), which the server saves with the new acceptance row.
 */
export default function HubTermsGate({ slug, version, links }: Props) {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  async function accept() {
    setBusy(true);
    setErr("");
    const res = await fetch(`/api/workspace/${slug}/hub/terms`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) router.refresh();
    else setErr(j.error ?? "Something went wrong. Please try again.");
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="hub-terms-title">
      <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
        <h2 id="hub-terms-title" className="text-lg font-bold text-navy-dark">Our Terms have changed</h2>
        <p className="mt-2 text-sm text-gray-600">
          We updated the Revalor Hub Terms of Service (version {version}). To keep managing your Hub listing, please read the new Terms and agree to them.
        </p>
        <label className="mt-4 flex items-start gap-2 text-sm text-gray-800">
          <input type="checkbox" className="mt-1" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>
            I have read and agree to the{" "}
            <a href={links.terms} target="_blank" rel="noopener noreferrer" className="underline">Terms of Service</a> and{" "}
            <a href={links.privacy} target="_blank" rel="noopener noreferrer" className="underline">Privacy Policy</a>, including the{" "}
            <strong>automatic renewal</strong>, <strong>3-month minimum term on monthly plans</strong>, <strong>no-refund policy</strong> (except a full refund if you cancel within 48 hours and before your build begins), and{" "}
            <strong>binding arbitration and class-action waiver</strong>. The Terms include our{" "}
            <a href={links.prohibited} target="_blank" rel="noopener noreferrer" className="underline">Prohibited Businesses Policy</a>.
          </span>
        </label>
        {err ? <p className="mt-3 text-sm text-red-600" role="alert">{err}</p> : null}
        <button
          type="button"
          disabled={!agreed || busy}
          onClick={accept}
          className="mt-5 w-full rounded-lg bg-navy-dark px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Saving…" : "I agree"}
        </button>
        <p className="mt-3 text-xs text-gray-500">Questions? Email info@revalorllc.com. You can also cancel your plan from this page.</p>
      </div>
    </div>
  );
}
