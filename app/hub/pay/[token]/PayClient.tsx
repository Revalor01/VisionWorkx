"use client";

import { useMemo, useState, useTransition } from "react";
import { planById, type Billing, type PlanId } from "@/lib/hub/getListed";
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION } from "@/lib/hub/legal";
import { orderFacts, orderSummary } from "@/lib/hub/terms";
import { startPayment } from "../actions";

interface Props {
  token: string;
  state: "pay" | "processing" | "active" | "closed";
  planId: PlanId;
  billing: Billing;
  business: string;
  configured: boolean;
  legal: { terms: string; privacy: string; prohibited: string };
}

export default function PayClient({ token, state, planId, billing, business, configured, legal }: Props) {
  const plan = planById(planId)!;
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  // Dates in the summary are worked out when the page opens (client side, so the clock is the customer's).
  const [now] = useState(() => new Date());
  const summary = useMemo(() => orderSummary(plan, orderFacts(plan, billing, now)), [plan, billing, now]);

  function pay() {
    setError("");
    start(async () => {
      const res = await startPayment(token, { acceptedTerms: agreed, termsVersion: CURRENT_TERMS_VERSION, privacyVersion: CURRENT_PRIVACY_VERSION });
      if (res.ok) window.location.href = res.url;
      else setError(res.error);
    });
  }

  return (
    <div className="hub-pad lg">
      <div className="hub-wrap lg-wrap">
        <h1 style={{ fontFamily: "var(--hub-display)", fontSize: 34, margin: "0 0 8px" }}>Complete your signup</h1>
        {state === "active" ? <p>Your {plan.name} plan for {business} is active. Check your email for the link to set up your login.</p> : null}
        {state === "processing" ? <p role="status">Thanks! We’re confirming your payment. This page updates within a minute; you’ll also get an email.</p> : null}
        {state === "closed" ? <p>This payment link is no longer active. Email info@revalorllc.com if you need help.</p> : null}
        {state === "pay" ? (
          <div className="gl-agree" data-testid="pay-box">
            <p style={{ margin: 0 }}>You’re approved. Review your plan for <strong>{business}</strong>, then pay securely through Stripe.</p>
            <div className="gl-order" data-testid="gl-order">
              <h5>Order summary</h5>
              <dl>{summary.lines.map((l) => <div key={l.label}><dt>{l.label}</dt><dd>{l.value}</dd></div>)}</dl>
              {summary.renewal ? <p>{summary.renewal}</p> : null}
              {summary.minimum ? <p><strong data-testid="gl-minimum">{summary.minimum}</strong></p> : null}
            </div>
            <label className="gl-check" htmlFor="pay-terms" style={{ display: "flex", gap: 12, alignItems: "flex-start", fontSize: 15, lineHeight: 1.5, cursor: "pointer" }}>
              <input id="pay-terms" type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>
                I have read and agree to the <a href={legal.terms} target="_blank" rel="noopener noreferrer">Terms of Service</a> and{" "}
                <a href={legal.privacy} target="_blank" rel="noopener noreferrer">Privacy Policy</a>, including the <strong>automatic renewal</strong>,{" "}
                <strong>3-month minimum term on monthly plans</strong>, <strong>no-refund policy</strong> (except a full refund if you cancel within 48 hours and before your build begins), and <strong>binding arbitration and class-action waiver</strong>.
                The Terms include our <a href={legal.prohibited} target="_blank" rel="noopener noreferrer">Prohibited Businesses Policy</a>.
              </span>
            </label>
            {!configured ? <p className="gl-error" role="alert">Online payment isn’t switched on yet. We’ll be in touch to finish your signup.</p> : null}
            {error ? <p className="gl-error" role="alert">{error}</p> : null}
            <button type="button" className="hub-btn hub-btn-copper" disabled={!agreed || pending || !configured} onClick={pay}>{pending ? "Opening checkout…" : "Continue to secure payment"}</button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
