import type { Metadata } from "next";
import Link from "next/link";
import { HUB_JOIN_PATH } from "@/lib/hub/config";
import { ADDONS, ADDON_TRIAL_DAYS, ADDON_YEARLY_DISCOUNT, PLANS, usd } from "@/lib/hub/getListed";
import { planTermsLine } from "@/lib/hub/terms";
import { hubUrl } from "@/lib/hub/host";
import { hubLinker } from "@/lib/hub/request";

export const metadata: Metadata = {
  title: "Plans & Pricing",
  description: "Revalor Hub plans: a free listing, or a microsite with booking and lead capture. Monthly or yearly.",
  alternates: { canonical: hubUrl("/pricing") },
};

// Prices, setup fees and features come from lib/hub/getListed.ts (the same source as /get-listed); nothing is hard-coded here.
export default async function PricingPage() {
  const href = await hubLinker();
  return (
    <>
      <section className="h2-hero h2-hero-slim" aria-labelledby="pr-title">
        <div className="h2-wrap">
          <p className="h2-kicker">Plans &amp; Pricing</p>
          <h1 id="pr-title" className="h2-h1">
            Start free. Upgrade only if you want to.
          </h1>
          <p className="h2-lede">Every business can list for free. Paid plans add a microsite we build for you, plus booking and lead capture.</p>
        </div>
      </section>

      <section className="h2-section" aria-label="Plans">
        <div className="h2-wrap">
          <ul className="h2-plans" data-testid="hub-pricing-plans">
            {PLANS.map((p) => {
              const free = p.monthly === 0;
              return (
                <li key={p.id} className={`h2-plan${p.popular ? " pop" : ""}`} data-testid={`pricing-${p.id}`}>
                  {p.popular && <span className="h2-plan-flag">Most popular</span>}
                  <h2>{p.name}</h2>
                  <p className="blurb">{p.blurb}</p>
                  <p className="price">
                    {free ? "Free" : usd(p.monthly)}
                    {!free && <span>/month</span>}
                  </p>
                  <p className="terms">
                    {free
                      ? "No card needed"
                      : `or ${usd(p.yearly ?? 0)}/year${p.setup ? ` · ${usd(p.setup)} setup on monthly, waived on yearly` : " · no setup fee"}`}
                  </p>
                  <ul className="h2-ticks">
                    {p.features.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                  {free ? (
                    <Link href={href(HUB_JOIN_PATH)} className="h2-btn h2-btn-primary">
                      Get Listed FREE
                    </Link>
                  ) : (
                    <Link href={`${href("/get-listed")}?plan=${p.id}#plans`} className="h2-btn h2-btn-ghost">
                      Choose {p.name}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="h2-fine" style={{ marginTop: 20 }} data-testid="pricing-terms-line">
            {planTermsLine("monthly")} Yearly plans also auto-renew and are non-refundable, with the same 48h exception.
          </p>
          <p className="h2-fine">
            Paid plans are reviewed by Revalor before you pay. Billing, renewal, minimum term and cancellation are set out in the{" "}
            <Link href={href("/terms")}>Terms of Service</Link> and shown again before checkout.
          </p>
        </div>
      </section>

      <section className="h2-section h2-alt" aria-labelledby="pr-addons">
        <div className="h2-wrap">
          <h2 id="pr-addons" className="h2-h2">
            VisionWorkx add-ons
          </h2>
          <p className="h2-sub">
            Optional for Hub Listing and Hub Page (Plus and Pro already include them). {ADDON_TRIAL_DAYS}-day free trial; {Math.round(ADDON_YEARLY_DISCOUNT * 100)}% off on
            yearly billing.
          </p>
          <ul className="h2-grid3" style={{ marginTop: 24 }}>
            {ADDONS.filter((a) => a.monthly > 0).map((a) => (
              <li key={a.id} className="h2-tile">
                <h3>{a.name}</h3>
                <p>{a.sub}</p>
              </li>
            ))}
          </ul>
          <div className="h2-cta-row" style={{ marginTop: 28 }}>
            <Link href={href("/get-listed")} className="h2-btn h2-btn-ghost">
              Build your plan
            </Link>
            <Link href={href("/microsite-vs-website")} className="h2-btn h2-btn-link">
              Microsite or full website? →
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
