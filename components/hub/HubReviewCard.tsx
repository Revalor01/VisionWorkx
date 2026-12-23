"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ReviewCard } from "@/lib/hub/review";

interface Props {
  slug: string;
  card: ReviewCard;
  canSubmit: boolean;
  /** What the published listing still needs (checked again on submit). */
  gaps: string[];
  profileUrl: string | null;
  /** Shown on the free plan: where to see paid upgrades. */
  pricingUrl: string | null;
}

const TONES: Record<ReviewCard["tone"], string> = {
  info: "border-sky-200 bg-sky-50",
  wait: "border-amber-200 bg-amber-50",
  warn: "border-orange-300 bg-orange-50",
  live: "border-green-200 bg-green-50",
  off: "border-gray-200 bg-gray-50",
};

/** Status card at the top of the owner's Hub tab: where the listing is in review, and Submit for review. */
export default function HubReviewCard({ slug, card, canSubmit, gaps: initialGaps, profileUrl, pricingUrl }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [gaps, setGaps] = useState(initialGaps);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/workspace/${slug}/hub/submit`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const j = await res.json().catch(() => ({}));
      if (res.ok) {
        router.refresh();
        return;
      }
      if (Array.isArray(j.gaps)) setGaps(j.gaps);
      setError(j.error ?? "Couldn't submit. Please try again.");
    } catch {
      setError("Couldn't submit. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`mb-6 max-w-3xl rounded-xl border p-5 ${TONES[card.tone]}`} data-testid="hub-review-card" data-tone={card.tone}>
      <h2 className="text-lg font-bold text-navy-dark">{card.title}</h2>
      <p className="mt-1 whitespace-pre-line text-gray-700" data-testid="hub-review-body">{card.body}</p>
      {canSubmit ? (
        <>
          {gaps.length ? (
            <div className="mt-3 text-sm text-gray-700" data-testid="hub-review-gaps">
              <p className="font-semibold">Before you submit, add and publish:</p>
              <ul className="mt-1 list-disc pl-5">
                {gaps.map((g) => <li key={g}>{g}</li>)}
              </ul>
            </div>
          ) : null}
          {error ? <p role="alert" className="mt-3 text-sm text-red-700">{error}</p> : null}
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="mt-4 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy-dark disabled:opacity-50"
            data-testid="hub-submit-review"
          >
            {busy ? "Submitting…" : "Submit for review"}
          </button>
          <p className="mt-2 text-xs text-gray-500">Publish your changes below first. Your listing stays private until we approve it.</p>
        </>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {profileUrl ? <a href={profileUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-navy hover:underline">View your live listing →</a> : null}
        {pricingUrl ? <a href={pricingUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-navy hover:underline">Want a website, booking or lead capture? See upgrades →</a> : null}
      </div>
    </section>
  );
}
