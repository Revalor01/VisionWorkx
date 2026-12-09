"use client";

import { useState } from "react";
import type { SocialBrand, SocialContent } from "@/lib/database.types";

type Draft = Pick<SocialContent, "id" | "brand_id" | "platform" | "hook" | "caption" | "created_at">;

// Lists plain old drafts (not in a monthly plan, not Renaissance campaign posts), lets the owner untick any
// to keep, and deletes the rest after one explicit confirm. Nothing is deleted until the red button is pressed.
export default function DraftCleanup({
  brands,
  setContent,
}: {
  brands: SocialBrand[];
  setContent: React.Dispatch<React.SetStateAction<SocialContent[]>>;
}) {
  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function load() {
    setOpen(true);
    setMsg("");
    setBusy(true);
    try {
      const res = await fetch("/api/social/drafts/cleanup");
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Couldn't load drafts");
      setDrafts(body.drafts);
      setPicked(new Set((body.drafts as Draft[]).map((d) => d.id)));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Couldn't load drafts");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const ids = [...picked];
    if (!ids.length) return;
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/social/drafts/cleanup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Delete failed");
      setContent((prev) => prev.filter((c) => !picked.has(c.id)));
      setDrafts((prev) => (prev ?? []).filter((d) => !picked.has(d.id)));
      setPicked(new Set());
      setMsg(`Deleted ${body.deleted} draft${body.deleted === 1 ? "" : "s"}.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  }

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  if (!open) {
    return (
      <button type="button" onClick={load} className="px-3 py-1.5 rounded-full text-xs font-medium border border-rose-400 text-rose-700 hover:bg-rose-50">
        Clean up old drafts
      </button>
    );
  }

  const list = drafts ?? [];
  return (
    <div className="w-full mt-2 mb-2 rounded-xl border border-rose-300 p-4 text-sm">
      <div className="flex items-center gap-2 flex-wrap">
        <strong>Clean up old drafts</strong>
        <span className="text-xs text-slate-500">
          Only plain drafts are listed. Monthly-plan posts, Renaissance campaign posts and anything approved, scheduled or posted are never shown or deleted.
        </span>
        <button type="button" onClick={() => setOpen(false)} className="ml-auto text-xs underline">
          Close
        </button>
      </div>
      {busy && !drafts && <p className="mt-2 text-xs">Loading…</p>}
      {drafts && (
        <>
          <div className="flex gap-3 mt-3 text-xs items-center">
            <span>
              {picked.size} of {list.length} ticked
            </span>
            <button type="button" className="underline" onClick={() => setPicked(new Set(list.map((d) => d.id)))}>
              Tick all
            </button>
            <button type="button" className="underline" onClick={() => setPicked(new Set())}>
              Untick all
            </button>
          </div>
          <ul className="mt-2 max-h-96 overflow-auto divide-y divide-slate-200/30">
            {list.map((d) => (
              <li key={d.id} className="py-1.5 flex gap-2 items-start">
                <input type="checkbox" checked={picked.has(d.id)} onChange={() => toggle(d.id)} className="mt-1" />
                <span className="text-xs">
                  <span className="opacity-70">
                    {brands.find((b) => b.id === d.brand_id)?.name ?? "—"} · {d.platform} · made {d.created_at.slice(0, 10)}
                  </span>
                  <br />
                  {(d.hook || d.caption).slice(0, 110)}
                </span>
              </li>
            ))}
            {!list.length && <li className="py-2 text-xs">No old drafts left.</li>}
          </ul>
          <button
            type="button"
            onClick={remove}
            disabled={busy || !picked.size}
            className="mt-3 px-3 py-2 rounded-lg bg-rose-600 text-white text-sm font-medium disabled:opacity-40"
          >
            {busy ? "Working…" : `Delete ${picked.size} draft${picked.size === 1 ? "" : "s"} — can't be undone`}
          </button>
        </>
      )}
      {msg && <p className="mt-2 text-xs">{msg}</p>}
    </div>
  );
}
