"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  ADDONS, ADDON_TRIAL_DAYS, PLANS, addonAllowed, addonById, addonPrice, dueAtLaunch, initialPlan, priceSmallPrint, isFreeOnly, planById, planPrice, setupDue, usd, visibleChecklist,
  type AddonId, type Billing, type PlanId,
} from "@/lib/hub/getListed";
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION } from "@/lib/hub/legal";
import { orderFacts, orderSummary, planTermsLine } from "@/lib/hub/terms";
import { submitEnquiry } from "./actions";
import Testimonials from "./Testimonials";

// v2: v1 saved the old pre-selected paid plan for every visitor, so its plan is not trusted.
const STORE = "hub-get-listed-v2";
const OLD_STORE = "hub-get-listed-v1";
const STEPS = ["Choose a plan", "Gather your checklist", "Send it to us", "Approve and go live"];

export interface LegalHrefs { terms: string; privacy: string; prohibited: string }

export default function GetListedClient({ joinHref, directoryHref, compareHref, legal, urlPlan }: { joinHref?: string; directoryHref: string; compareHref: string; legal: LegalHrefs; urlPlan?: string }) {
  const [planId, setPlanId] = useState<PlanId>(() => initialPlan(urlPlan, undefined));
  // Only a plan the visitor picked is remembered.
  const [picked, setPicked] = useState(() => !!planById(urlPlan ?? ""));
  const [billing, setBilling] = useState<Billing>("monthly");
  const [addonId, setAddonId] = useState<AddonId>("none");
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState({ name: "", business: "", email: "", phone: "", company_url: "" });
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  // Agreement is tied to the plan and billing it was given for: change either and the box clears.
  const [agreedFor, setAgreedFor] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [pending, start] = useTransition();

  // Restore progress so a client can come back to the checklist.
  // Reading localStorage must wait until after hydration, so this one-time restore sets state in an effect.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORE);
      const s = JSON.parse(saved ?? localStorage.getItem(OLD_STORE) ?? "{}");
      if (saved && planById(s.planId)) {
        setPlanId(initialPlan(urlPlan, s.planId));
        setPicked(true);
      }
      if (s.billing === "yearly") setBilling("yearly");
      if (addonById(s.addonId)) setAddonId(s.addonId);
      if (s.checks && typeof s.checks === "object") setChecks(s.checks);
    } catch {}
    setLoaded(true);
  }, [urlPlan]);
  /* eslint-enable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(STORE, JSON.stringify({ planId: picked ? planId : undefined, billing, addonId, checks })); } catch {}
  }, [loaded, picked, planId, billing, addonId, checks]);

  const plan = planById(planId)!;
  const yearly = billing === "yearly" && plan.yearly !== null;
  const bill: Billing = yearly ? "yearly" : "monthly";
  const addon = addonAllowed(plan) ? addonById(addonId)! : ADDONS[0];
  const free = isFreeOnly(plan.id, addon.id);
  const items = useMemo(() => visibleChecklist(plan, addon.id), [plan, addon.id]);
  const done = items.filter((i) => checks[i.id]).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  const groups = useMemo(() => {
    const out: { name: string; items: typeof items }[] = [];
    for (const i of items) {
      let g = out.find((x) => x.name === i.group);
      if (!g) out.push((g = { name: i.group, items: [] }));
      g.items.push(i);
    }
    return out;
  }, [items]);
  const per = yearly ? "/yr" : "/mo";
  const agreeKey = `${plan.id}:${bill}`;
  const agreed = agreedFor === agreeKey;
  const facts = useMemo(() => (loaded ? orderFacts(plan, bill, new Date()) : null), [loaded, plan, bill]);
  const summary = facts ? orderSummary(plan, facts) : null;

  function send(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    start(async () => {
      const res = await submitEnquiry({ ...form, plan: plan.id, billing: bill, addon: addon.id, acceptedTerms: agreed, termsVersion: CURRENT_TERMS_VERSION, privacyVersion: CURRENT_PRIVACY_VERSION, ready: items.filter((i) => checks[i.id]).map((i) => i.id) });
      if (res.ok) {
        setSent(true);
        try { localStorage.removeItem(STORE); } catch {}
      } else setError(res.error);
    });
  }

  return (
    <div className="gl">
      <section className="gl-hero hub-pad">
        <div className="hub-wrap">
          <a href={directoryHref} className="gl-back">← Back to the directory</a>
          <h1>Get your business on Revalor Hub</h1>
          <p>Pick a plan, gather what’s on the checklist, and send it to us. We build your listing and microsite for you.{" "}<a href={compareHref} className="gl-compare">Microsite or full website? Compare →</a>
            {joinHref ? <>{" "}<a href={joinHref} className="gl-free" data-testid="gl-free-link">Just want the free listing? Get Listed FREE →</a></> : null}</p>
          <ol className="gl-steps">
            {STEPS.map((s, i) => (
              <li key={s}><span>{i + 1}</span>{s}</li>
            ))}
          </ol>
        </div>
      </section>

      <section id="plans" className="hub-pad gl-sec">
        <div className="hub-wrap">
          <div className="gl-head">
            <div>
              <h2>1. Choose your plan</h2>
              <p className="hub-sub">Every plan includes your directory listing.</p>
            </div>
            <div role="group" aria-label="Billing period" className="gl-toggle">
              <button type="button" aria-pressed={billing === "monthly"} onClick={() => setBilling("monthly")}>Monthly</button>
              <button type="button" aria-pressed={billing === "yearly"} onClick={() => setBilling("yearly")}>Yearly · save up to 2 months</button>
            </div>
          </div>
          <div className="gl-proof" data-testid="gl-proof">
            <ul>
              <li><a href="https://www.ncccc.com/" target="_blank" rel="noopener noreferrer">Proud member of the New Castle County Chamber of Commerce</a></li>
              <li>Powering a private community directory — 14 members, 10 business listings</li>
            </ul>
            <Testimonials />
            <p><strong>Paid plans: Nothing charged today. Pay by emailed link before we build. Cancel within 48 hours of signing up, before we build, for a full refund.</strong></p>
          </div>
          <div className="gl-plans">
            {PLANS.map((p) => {
              const on = p.id === planId;
              return (
                <div key={p.id} className={`gl-plan${on ? " on" : ""}`} data-testid={`plan-${p.id}`}>
                  <div className="gl-plan-top">
                    <h3>{p.name}</h3>
                    {p.popular ? <span className="gl-pop">Most popular</span> : null}
                  </div>
                  <p className="gl-blurb">{p.blurb}</p>
                  <div className="gl-price">
                    <strong>{p.monthly === 0 ? "Free" : usd(p.monthly)}</strong>
                    <span>{p.monthly === 0 ? "" : "/month"}</span>
                  </div>
                  <div className="gl-setup">
                    {priceSmallPrint(p).map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </div>
                  <ul>
                    {p.features.map((f) => (
                      <li key={f}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#b8572a" strokeWidth="2.6" aria-hidden="true"><path d="m5 12 5 5L20 7" /></svg>
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                  <button type="button" aria-pressed={on} onClick={() => { setPlanId(p.id); setPicked(true); }} className="gl-pick">
                    {on ? "Selected" : `Choose ${p.name}`}
                  </button>
                </div>
              );
            })}
          </div>
          <p className="gl-terms-line" data-testid="gl-terms-line">
            {planTermsLine(billing)} <a href={legal.terms} target="_blank" rel="noopener noreferrer">Terms of Service</a>
          </p>

          {addonAllowed(plan) ? (
            <div className="gl-addons">
              <h3>Optional: add booking and lead capture</h3>
              <p>VisionWorkx modules: online booking, lead capture, quote calculator and intake forms, with automatic confirmation emails. {ADDON_TRIAL_DAYS}-day free trial; save 20% yearly. Hub Plus and Pro include these.</p>
              <div className="gl-addon-grid">
                {ADDONS.map((a) => (
                  <button key={a.id} type="button" aria-pressed={a.id === addon.id} className={a.id === addon.id ? "on" : ""} onClick={() => setAddonId(a.id)}>
                    <strong>{a.name}</strong>
                    <span>{a.sub}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <section id="checklist" className="hub-pad gl-sec" style={{ paddingTop: 24, paddingBottom: 88 }}>
        <div className="hub-wrap gl-cols">
          <main className="gl-main">
            <div>
              <h2>2. Gather what we need</h2>
              <p className="hub-sub">Your checklist updates with the plan you pick. Tick items off as you get them ready.</p>
              <div className="gl-progress">
                <div><strong>{done} of {items.length} items ready</strong><span>{pct}%</span></div>
                <div className="gl-bar"><i style={{ width: `${pct}%` }} /></div>
              </div>
            </div>
            {groups.map((g) => (
              <div key={g.name} className="gl-group">
                <div className="gl-group-head">
                  <h3>{g.name}</h3>
                  <span>{g.items.filter((i) => checks[i.id]).length} of {g.items.length}</span>
                </div>
                {g.items.map((i) => (
                  <label key={i.id} htmlFor={`ck-${i.id}`} className="gl-item">
                    <input id={`ck-${i.id}`} type="checkbox" checked={!!checks[i.id]} onChange={() => setChecks((c) => ({ ...c, [i.id]: !c[i.id] }))} />
                    <span>
                      <b className={checks[i.id] ? "done" : ""}>{i.label}</b>
                      <small>{i.hint}</small>
                    </span>
                  </label>
                ))}
              </div>
            ))}
          </main>

          <aside className="gl-aside">
            <h3>Your summary</h3>
            <dl>
              <div><dt>Plan</dt><dd>{plan.name}</dd></div>
              <div><dt>Billing</dt><dd>{free ? "None" : yearly ? "Yearly" : "Monthly"}</dd></div>
              <div><dt>{plan.name}</dt><dd>{plan.monthly === 0 ? "Free" : `${usd(planPrice(plan, bill))}${per}`}</dd></div>
              <div><dt>One-time setup</dt><dd>{setupDue(plan, bill) ? usd(setupDue(plan, bill)) : plan.setup ? "Waived" : "None"}</dd></div>
              {addon.id !== "none" ? <div><dt>{addon.name}</dt><dd>{usd(addonPrice(addon, bill))}{per} after trial</dd></div> : null}
            </dl>
            <div className="gl-due">
              <span>{free ? "Due now" : "Due when you pay"}</span>
              <strong data-testid="gl-due">{usd(dueAtLaunch(plan, bill))}</strong>
              <small>
                {free ? "The free listing costs nothing and has no minimum term." : `${setupDue(plan, bill) ? "Setup plus your first " : "Your first "}${yearly ? "year" : "month"}.`}
                {addon.id !== "none" ? ` Add-on billed after its ${ADDON_TRIAL_DAYS}-day free trial.` : ""}
              </small>
            </div>

            {free ? (
              <a href={joinHref} className="hub-btn hub-btn-copper" data-testid="gl-free-cta">Get Listed FREE</a>
            ) : sent ? (
              <div className="gl-thanks" role="status">
                <h4>Thanks, we’ve got it</h4>
                <p>We’ll email you within one business day to confirm and collect your files.</p>
              </div>
            ) : (
              <form onSubmit={send} className="gl-form" noValidate>
                <h4>3. Send it to us</h4>
                <label>Your name<input type="text" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
                <label>Business name<input type="text" autoComplete="organization" value={form.business} onChange={(e) => setForm({ ...form, business: e.target.value })} required /></label>
                <label>Email<input type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></label>
                <label>Phone (optional)<input type="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
                <input type="text" name="company_url" tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.company_url} onChange={(e) => setForm({ ...form, company_url: e.target.value })} className="gl-hp" />
                {error ? <p className="gl-error" role="alert">{error}</p> : null}
                <div className="gl-agree" data-testid="gl-agree">
                  {summary ? (
                    <div className="gl-order" data-testid="gl-order">
                      <h5>Order summary</h5>
                      <dl>
                        {summary.lines.map((l) => (
                          <div key={l.label}><dt>{l.label}</dt><dd>{l.value}</dd></div>
                        ))}
                      </dl>
                      {summary.renewal ? <p>{summary.renewal}</p> : null}
                      {summary.minimum ? <p><strong data-testid="gl-minimum">{summary.minimum}</strong></p> : null}
                    </div>
                  ) : null}
                  <label className="gl-check" htmlFor="gl-terms">
                    <input id="gl-terms" type="checkbox" checked={agreed} onChange={(e) => setAgreedFor(e.target.checked ? agreeKey : "")} />
                    <span>
                      I have read and agree to the{" "}
                      <a href={legal.terms} target="_blank" rel="noopener noreferrer">Terms of Service</a> and{" "}
                      <a href={legal.privacy} target="_blank" rel="noopener noreferrer">Privacy Policy</a>, including the{" "}
                      <strong>automatic renewal</strong>, <strong>3-month minimum term on monthly plans</strong>, <strong>no-refund policy</strong> (except a full refund if you cancel within 48 hours and before your build begins), and{" "}
                      <strong>binding arbitration and class-action waiver</strong>. The Terms include our{" "}
                      <a href={legal.prohibited} target="_blank" rel="noopener noreferrer">Prohibited Businesses Policy</a>.
                    </span>
                  </label>
                </div>
                <button type="submit" disabled={pending || !agreed} className="hub-btn hub-btn-copper">{pending ? "Sending…" : "Send to Revalor"}</button>
              </form>
            )}
          </aside>
        </div>
      </section>
    </div>
  );
}
