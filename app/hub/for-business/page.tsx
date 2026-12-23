import type { Metadata } from "next";
import Link from "next/link";
import { HUB_JOIN_PATH } from "@/lib/hub/config";
import { PLANS, usd } from "@/lib/hub/getListed";
import { hubUrl } from "@/lib/hub/host";
import { hubLinker } from "@/lib/hub/request";

export const metadata: Metadata = {
  title: "For Business",
  description: "List your local business on Revalor Hub for free. Get discovered, show a professional profile, and let customers call or find you in one tap.",
  alternates: { canonical: hubUrl("/for-business") },
};

const BENEFITS = [
  { t: "Be found where locals look", d: "Your listing appears in your category, your towns and Hub search." },
  { t: "Look professional", d: "Logo, description, services, hours and photos, laid out cleanly on any phone." },
  { t: "Customers reach you directly", d: "Call and Directions buttons go straight to you. We never sit in the middle." },
  { t: "Veteran-owned badge", d: "Eligible veteran-owned businesses get the star badge and the spotlight section." },
  { t: "Edit any time", d: "Change your details, hours and photos yourself from your owner dashboard." },
  { t: "Grow when you’re ready", d: "Add a microsite, booking or lead capture later. Upgrades are always optional." },
];

const STEPS = [
  { t: "Create your free account", d: "Business name, category, area and email. No credit card, no paid plan to choose." },
  { t: "Complete your profile", d: "Add your description, services, hours, photos and contact details, then preview it." },
  { t: "Submit for review", d: "We check every listing against our Terms before it goes live, and email you when it does." },
];

export default async function ForBusinessPage() {
  const href = await hubLinker();
  const free = PLANS.find((p) => p.id === "listing")!;
  const paid = PLANS.filter((p) => p.monthly > 0);
  const from = Math.min(...paid.map((p) => p.monthly));
  return (
    <>
      <section className="h2-hero h2-hero-slim" aria-labelledby="fb-title">
        <div className="h2-wrap">
          <p className="h2-kicker">For Business</p>
          <h1 id="fb-title" className="h2-h1">
            Your business deserves to be discovered.
          </h1>
          <p className="h2-lede">A free Revalor Hub listing helps local customers find you, see what you offer, and contact you directly.</p>
          <div className="h2-cta-row">
            <Link href={href(HUB_JOIN_PATH)} className="h2-btn h2-btn-primary h2-btn-lg">
              Get Listed FREE
            </Link>
            <Link href={href("/pricing")} className="h2-btn h2-btn-ghost h2-btn-lg">
              Plans &amp; Pricing
            </Link>
          </div>
        </div>
      </section>

      <section className="h2-section" aria-labelledby="fb-benefits">
        <div className="h2-wrap">
          <h2 id="fb-benefits" className="h2-h2">
            What you get with a free listing
          </h2>
          <ul className="h2-grid3">
            {BENEFITS.map((b) => (
              <li key={b.t} className="h2-tile">
                <h3>{b.t}</h3>
                <p>{b.d}</p>
              </li>
            ))}
          </ul>
          <p className="h2-fine" style={{ marginTop: 20 }}>
            We don’t promise a number of calls, leads or search rankings. A listing makes you easier to find; customers decide who to contact.
          </p>
        </div>
      </section>

      <section className="h2-section h2-alt" aria-labelledby="fb-how">
        <div className="h2-wrap">
          <h2 id="fb-how" className="h2-h2">
            How it works
          </h2>
          <ol className="h2-steps">
            {STEPS.map((s, i) => (
              <li key={s.t}>
                <span className="n">{i + 1}</span>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="h2-section" aria-labelledby="fb-upgrade">
        <div className="h2-wrap h2-two">
          <div>
            <h2 id="fb-upgrade" className="h2-h2">
              Want more than a listing?
            </h2>
            <p className="h2-sub">
              Paid plans add a microsite we build for you, a second page, booking and lead capture. Plans start at {usd(from)}/month. Your free listing never
              changes into a paid plan unless you choose one.
            </p>
            <div className="h2-cta-row">
              <Link href={href("/pricing")} className="h2-btn h2-btn-ghost">
                Compare plans
              </Link>
              <Link href={href("/microsite-vs-website")} className="h2-btn h2-btn-link">
                Why a microsite →
              </Link>
            </div>
          </div>
          <div className="h2-tile">
            <h3>{free.name} · Free</h3>
            <ul className="h2-ticks">
              {free.features.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            <Link href={href(HUB_JOIN_PATH)} className="h2-btn h2-btn-primary" style={{ marginTop: 20, width: "100%" }}>
              Get Listed FREE
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
