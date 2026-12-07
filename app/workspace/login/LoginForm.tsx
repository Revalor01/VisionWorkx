"use client";

import { useState } from "react";
import { modulesBrowserClient } from "@/lib/modules/supabase-browser";
import { authErrorMessage } from "@/lib/modules/password";

// Workspace sign-in: email + password first. Fallbacks email a link that works in any
// browser (lib/modules/authLinks.ts): a one-time sign-in link, or a password reset.

type Mode = "password" | "link" | "reset";

export default function LoginForm({ next }: { next: string }) {
  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");

  function switchTo(m: Mode) {
    setMode(m);
    setError("");
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const addr = email.trim().toLowerCase();
    if (!addr) return setError("Please enter your email.");
    setBusy(true);
    setError("");
    if (mode === "password") {
      const { error } = await modulesBrowserClient().auth.signInWithPassword({ email: addr, password });
      if (error) {
        setBusy(false);
        return setError(authErrorMessage(error.message, "sign_in"));
      }
      window.location.assign(next);
      return;
    }
    const res = await fetch("/api/workspace/auth/email-link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: addr, kind: mode === "reset" ? "reset" : "sign_in", next }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) return setError(data.error || "We couldn't send the email just now. Please try again in a minute.");
    setSent(addr);
  }

  if (sent) {
    return (
      <div role="status" className="text-center">
        <p className="mb-2 text-lg font-semibold text-navy-dark">Check your email</p>
        <p className="text-sm text-gray-600">
          If <strong>{sent}</strong> has a workspace, we&apos;ve sent it {mode === "reset" ? "a link to choose a new password" : "a sign-in link"}. It works once, in any browser, and
          expires in an hour.
        </p>
        <button type="button" onClick={() => { setSent(""); switchTo("password"); }} className="mt-4 text-sm font-semibold text-navy hover:underline">
          Back to sign in
        </button>
      </div>
    );
  }

  const input = "mt-1.5 w-full rounded-xl border border-gray-300 px-4 py-3 text-base font-normal focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/20";
  const link = "text-sm font-semibold text-navy hover:underline";
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {mode === "reset" && <p className="text-sm text-gray-600">Enter your email and we&apos;ll send you a link to choose a new password.</p>}
      <label htmlFor="ws-email" className="block text-sm font-semibold text-gray-700">
        Work email
        <input id="ws-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
      </label>
      {mode === "password" && (
        <label htmlFor="ws-password" className="block text-sm font-semibold text-gray-700">
          Password
          <input id="ws-password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
        </label>
      )}
      <button type="submit" disabled={busy} className="w-full rounded-xl bg-navy-dark py-3 font-semibold text-white hover:bg-navy disabled:opacity-60">
        {busy ? (mode === "password" ? "Signing in…" : "Sending…") : mode === "password" ? "Sign in" : mode === "reset" ? "Email me a reset link" : "Email me a sign-in link"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-between gap-2 pt-1">
        {mode === "password" ? (
          <>
            <button type="button" onClick={() => switchTo("reset")} className={link}>
              Forgot your password?
            </button>
            <button type="button" onClick={() => switchTo("link")} className={link}>
              Email me a sign-in link instead
            </button>
          </>
        ) : (
          <button type="button" onClick={() => switchTo("password")} className={link}>
            Sign in with a password
          </button>
        )}
      </div>
      {mode === "password" && <p className="text-xs text-gray-500">No password yet? Use &quot;Email me a sign-in link instead&quot;, then set one in Settings.</p>}
    </form>
  );
}
