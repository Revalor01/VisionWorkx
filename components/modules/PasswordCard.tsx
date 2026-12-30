"use client";

import { useState, useSyncExternalStore } from "react";
import { modulesBrowserClient } from "@/lib/modules/supabase-browser";
import { authErrorMessage, passwordProblem, PASSWORD_MIN } from "@/lib/modules/password";

// Set or change the signed-in owner's password (Supabase Auth keeps it). Used in
// workspace Settings, on onboarding and on the reset-password page.

const noop = () => () => {};

export default function PasswordCard(props: { title?: string; intro?: string; done?: string; afterSave?: string }) {
  // False in the server-rendered page, true once this script is running: until
  // then a click would be silently dropped, so the form stays disabled.
  const ready = useSyncExternalStore(noop, () => true, () => false);
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(pw, confirm);
    if (problem) return setMsg({ kind: "err", text: problem });
    setBusy(true);
    setMsg(null);
    const { error } = await modulesBrowserClient().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setMsg({ kind: "err", text: authErrorMessage(error.message, "set") });
    setPw("");
    setConfirm("");
    setMsg({ kind: "ok", text: props.done ?? "Password saved. Next time, sign in with your email and this password." });
    if (props.afterSave) window.location.assign(props.afterSave);
  }

  const input = "mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-base font-normal focus:border-navy focus:outline-none";
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-6" aria-labelledby="pw-title">
      <h2 id="pw-title" className="text-lg font-bold text-navy-dark">{props.title ?? "Your password"}</h2>
      <p className="mt-1 text-sm text-gray-600">
        {props.intro ?? "Set a password so you can sign in from any device with your email and password, no email link needed."}
      </p>
      <form onSubmit={onSubmit} noValidate className="mt-4 grid gap-3 sm:max-w-md">
        <label htmlFor="pw-new" className="block text-sm font-semibold text-gray-700">
          New password <span className="font-normal text-gray-500">(at least {PASSWORD_MIN} characters)</span>
          <input id="pw-new" type="password" autoComplete="new-password" disabled={!ready} className={input} value={pw} onChange={(e) => setPw(e.target.value)} />
        </label>
        <label htmlFor="pw-confirm" className="block text-sm font-semibold text-gray-700">
          Type it again
          <input id="pw-confirm" type="password" autoComplete="new-password" disabled={!ready} className={input} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        <div>
          <button type="submit" disabled={!ready || busy} className="rounded-xl bg-navy-dark px-5 py-2.5 font-semibold text-white hover:bg-navy disabled:opacity-60">
            {busy ? "Saving…" : "Save password"}
          </button>
        </div>
        <p role={msg?.kind === "err" ? "alert" : "status"} aria-live="polite" className={`text-sm ${msg?.kind === "err" ? "text-red-600" : "text-emerald-700"}`}>
          {msg?.text ?? ""}
        </p>
      </form>
    </section>
  );
}
