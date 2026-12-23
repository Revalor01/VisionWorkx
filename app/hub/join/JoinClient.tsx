"use client";

import { useState, type FormEvent } from "react";
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION } from "@/lib/hub/legal";
import { joinHub } from "./actions";
import { track } from "../_components/track";

interface Props {
  categories: { slug: string; name: string }[];
  signInHref: string;
  legal: { terms: string; privacy: string; prohibited: string };
}

const EMPTY = { name: "", business: "", email: "", phone: "", city: "", region: "", category: "", company_url: "" };

export default function JoinClient({ categories, signInHref, legal }: Props) {
  const [form, setForm] = useState(EMPTY);
  const [agreed, setAgreed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [started, setStarted] = useState(false);
  // First time the visitor starts typing: one hub_signup_started (nothing they type is sent).
  const markStarted = () => {
    if (started) return;
    setStarted(true);
    track("hub_signup_started");
  };
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  async function send(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!form.name.trim() || !form.business.trim() || !form.email.trim() || !form.city.trim()) {
      setError("Please fill in your name, business name, email and town.");
      return;
    }
    if (!agreed) {
      setError("Please agree to the Terms of Service and Privacy Policy to continue.");
      return;
    }
    setPending(true);
    try {
      const res = await joinHub({ ...form, acceptedTerms: agreed, termsVersion: CURRENT_TERMS_VERSION, privacyVersion: CURRENT_PRIVACY_VERSION });
      if (res.ok) setSentTo(form.email.trim());
      else setError(res.error);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (sentTo) {
    return (
      <div className="h2-search-card h2-join-done" role="status" data-testid="join-done">
        <h2 className="h2-search-title">Check your email</h2>
        <p>We sent a sign-in link to <strong>{sentTo}</strong>. Open it to finish your profile, then submit it for review.</p>
        <p className="h2-fine">Your listing stays private until we approve it. No email after a few minutes? Check spam, or use <a href={signInHref}>Sign In</a> to get a new link.</p>
      </div>
    );
  }

  return (
    <form onSubmit={send} onFocus={markStarted} className="h2-search-card h2-join-form" noValidate data-testid="join-form" aria-labelledby="join-form-title">
      <h2 id="join-form-title" className="h2-search-title">Create your free account</h2>
      <label>
        <span>Your name</span>
        <span className="h2-field"><input type="text" autoComplete="name" value={form.name} onChange={set("name")} required maxLength={100} /></span>
      </label>
      <label>
        <span>Business name</span>
        <span className="h2-field"><input type="text" autoComplete="organization" value={form.business} onChange={set("business")} required maxLength={120} /></span>
      </label>
      <label>
        <span>Email</span>
        <span className="h2-field"><input type="email" autoComplete="email" value={form.email} onChange={set("email")} required maxLength={200} /></span>
      </label>
      {categories.length ? (
        <label>
          <span>Category</span>
          <span className="h2-field">
            <select value={form.category} onChange={set("category")}>
              <option value="">Choose later</option>
              {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
          </span>
        </label>
      ) : null}
      <div className="h2-join-row">
        <label>
          <span>Town or city</span>
          <span className="h2-field"><input type="text" autoComplete="address-level2" value={form.city} onChange={set("city")} required maxLength={100} /></span>
        </label>
        <label>
          <span>State</span>
          <span className="h2-field"><input type="text" autoComplete="address-level1" value={form.region} onChange={set("region")} maxLength={50} /></span>
        </label>
      </div>
      <label>
        <span>Business phone (optional)</span>
        <span className="h2-field"><input type="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} maxLength={40} /></span>
      </label>
      <input type="text" name="company_url" tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.company_url} onChange={set("company_url")} className="h2-hp" />
      <label className="h2-join-check" htmlFor="join-terms">
        <input id="join-terms" type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>
          I have read and agree to the{" "}
          <a href={legal.terms} target="_blank" rel="noopener noreferrer">Terms of Service</a> and{" "}
          <a href={legal.privacy} target="_blank" rel="noopener noreferrer">Privacy Policy</a>, including the{" "}
          <strong>automatic renewal</strong>, <strong>3-month minimum term on monthly plans</strong>, <strong>no-refund policy</strong>, and{" "}
          <strong>binding arbitration and class-action waiver</strong>. The Terms include our{" "}
          <a href={legal.prohibited} target="_blank" rel="noopener noreferrer">Prohibited Businesses Policy</a>.
        </span>
      </label>
      <p className="h2-fine" style={{ marginTop: 0 }}>The free listing costs nothing and has no minimum term.</p>
      {error ? <p className="h2-join-error" role="alert">{error}</p> : null}
      <button type="submit" disabled={pending} className="h2-btn h2-btn-primary h2-btn-lg" data-testid="join-submit">
        {pending ? "Setting up…" : "Create free listing"}
      </button>
      <p className="h2-fine" style={{ marginTop: 0 }}>Already listed? <a href={signInHref}>Sign in</a></p>
    </form>
  );
}
