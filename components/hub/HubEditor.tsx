"use client";
/* eslint-disable @next/next/no-img-element -- previews of the owner's uploaded photos */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { modulesBrowserClient } from "@/lib/modules/supabase-browser";
import { HUB_MEDIA_BUCKET, MAX_CATEGORIES, MAX_ITEMS, MEDIA_MAX_BYTES, MEDIA_TYPES, SOCIAL_KEYS, type DraftSection, type HubDraft } from "@/lib/hub/editor";
import { DAYS, DAY_LABELS } from "@/lib/hub/hours";
import type { HubDay, HubSectionType, HubStatus } from "@/lib/hub/types";

type Tab = "profile" | "hours" | "photos" | "sections" | "look";
type TemplateOption = { key: string; label: string; themes: { key: string; label: string; brand: string; accent: string }[] };

const SECTION_LABELS: Record<HubSectionType, string> = {
  services: "Services",
  testimonials: "Customer reviews",
  gallery: "Photo gallery",
  faq: "Questions & answers",
  cta: "Closing call to action",
};
const SOCIAL_LABELS: Record<string, string> = {
  facebook: "Facebook", instagram: "Instagram", linkedin: "LinkedIn", youtube: "YouTube", tiktok: "TikTok",
  x: "X (Twitter)", google: "Google Business", yelp: "Yelp", nextdoor: "Nextdoor",
};
const STATUS_TEXT: Record<HubStatus, string> = {
  active: "Live on Revalor Hub",
  draft: "Not live yet — Revalor turns your listing on",
  paused: "Paused — not visible to visitors",
};

const input = "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-navy focus:outline-none";
const label = "block text-sm font-medium text-gray-700";
const card = "rounded-xl border border-gray-200 bg-white p-5";
const smallBtn = "rounded-md border border-gray-300 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-40";

export default function HubEditor(props: {
  slug: string;
  tierLabel: string;
  status: HubStatus;
  initial: HubDraft;
  hasDraft: boolean;
  draftUpdatedAt: string | null;
  categories: { slug: string; name: string }[];
  sectionTypes: HubSectionType[];
  canStyle: boolean;
  /** The upgrade card is on this page, so the locked Look tab can point to it. */
  canUpgrade: boolean;
  templates: TemplateOption[];
  liveUrls: { profile: string; site: string | null };
}) {
  const [d, setD] = useState<HubDraft>(props.initial);
  const [tab, setTab] = useState<Tab>("profile");
  const [dirty, setDirty] = useState(false);
  const [hasDraft, setHasDraft] = useState(props.hasDraft);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string; list?: string[] } | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const api = `/api/workspace/${props.slug}/hub`;
  const router = useRouter();

  function update(fn: (draft: HubDraft) => HubDraft) {
    setD((prev) => fn(structuredClone(prev)));
    setDirty(true);
    setMessage(null);
  }
  const setProfile = <K extends keyof HubDraft["profile"]>(k: K, v: HubDraft["profile"][K]) =>
    update((x) => ({ ...x, profile: { ...x.profile, [k]: v } }));

  async function call(method: string, path: string, body?: unknown) {
    const res = await fetch(`${api}${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMessage({ kind: "error", text: json.error ?? "Something went wrong. Please try again.", list: json.errors });
      return null;
    }
    return json;
  }

  async function save(): Promise<boolean> {
    setBusy("save");
    const res = await call("PUT", "/draft", d);
    setBusy(null);
    if (!res) return false;
    setD(res.draft);
    setDirty(false);
    setHasDraft(true);
    setMessage({ kind: "ok", text: "Draft saved. Visitors still see your published version." });
    return true;
  }

  async function preview(view: "site" | "profile") {
    const win = window.open("about:blank", "_blank");
    if (dirty && !(await save())) {
      win?.close();
      return;
    }
    const url = `/hub-preview/${props.slug}?view=${view}`;
    if (win) win.location.href = url;
    else router.push(url);
  }

  async function publish() {
    setBusy("publish");
    const res = await call("POST", "/publish", d);
    setBusy(null);
    if (!res) return;
    setD(res.live);
    setDirty(false);
    setHasDraft(false);
    setMessage({ kind: "ok", text: props.status === "active" ? "Published — your changes are live now." : "Published. Your changes will show once Revalor turns your listing on." });
  }

  async function discard() {
    setConfirmDiscard(false);
    setBusy("discard");
    const res = await call("DELETE", "/draft");
    setBusy(null);
    if (!res) return;
    setD(res.live);
    setDirty(false);
    setHasDraft(false);
    setMessage({ kind: "ok", text: "Draft discarded. You're looking at what's live." });
  }

  async function uploadPhoto(file: File): Promise<string | null> {
    if (!MEDIA_TYPES[file.type]) {
      setMessage({ kind: "error", text: "Photos must be JPG, PNG or WebP." });
      return null;
    }
    if (file.size > MEDIA_MAX_BYTES) {
      setMessage({ kind: "error", text: "Photos must be 5 MB or smaller." });
      return null;
    }
    setBusy("upload");
    const ticket = await call("POST", "/upload", { type: file.type, size: file.size });
    if (!ticket) {
      setBusy(null);
      return null;
    }
    const { error } = await modulesBrowserClient()
      .storage.from(HUB_MEDIA_BUCKET)
      .uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: file.type });
    setBusy(null);
    if (error) {
      setMessage({ kind: "error", text: "The photo didn't upload. Please try again." });
      return null;
    }
    return ticket.publicUrl as string;
  }

  const tabs: [Tab, string][] = [
    ["profile", "Profile"],
    ["hours", "Hours"],
    ["photos", "Photos"],
    ["sections", "Sections"],
    ["look", "Look"],
  ];

  return (
    <div className="space-y-6" data-testid="hub-editor">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-dark">Your Revalor Hub listing</h1>
          <p className="mt-1 text-sm text-gray-600">
            {props.tierLabel} plan · {STATUS_TEXT[props.status]} ·{" "}
            <a href={props.liveUrls.profile} target="_blank" rel="noopener noreferrer" className="text-navy underline">directory page</a>
            {props.liveUrls.site && (
              <>
                {" · "}
                <a href={props.liveUrls.site} target="_blank" rel="noopener noreferrer" className="text-navy underline">your site</a>
              </>
            )}
          </p>
          <p className="mt-1 text-sm">
            <a href={`/workspace/${props.slug}/hub/help`} className="font-medium text-navy underline" data-testid="hub-help-link">How this page works: a field-by-field guide</a>
          </p>
          <p className="mt-1 text-sm text-gray-500" data-testid="hub-state">
            {dirty ? "Unsaved changes" : hasDraft ? "Draft saved — not published yet" : "Showing what's live"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={save} disabled={!!busy || !dirty} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50" data-testid="hub-save">
            {busy === "save" ? "Saving…" : "Save draft"}
          </button>
          <button onClick={() => preview(props.liveUrls.site ? "site" : "profile")} disabled={!!busy} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50" data-testid="hub-preview">
            Preview
          </button>
          <button onClick={publish} disabled={!!busy || (!dirty && !hasDraft)} className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy-dark disabled:opacity-50" data-testid="hub-publish">
            {busy === "publish" ? "Publishing…" : "Publish"}
          </button>
          {(dirty || hasDraft) &&
            (confirmDiscard ? (
              <span className="flex items-center gap-2 text-sm">
                Discard all unpublished changes?
                <button onClick={discard} className="rounded-lg bg-red-600 px-3 py-2 font-medium text-white" data-testid="hub-discard-confirm">Discard</button>
                <button onClick={() => setConfirmDiscard(false)} className="rounded-lg border border-gray-300 px-3 py-2">Keep</button>
              </span>
            ) : (
              <button onClick={() => setConfirmDiscard(true)} disabled={!!busy} className="rounded-lg px-3 py-2 text-sm text-gray-500 hover:bg-gray-100" data-testid="hub-discard">
                Discard draft
              </button>
            ))}
        </div>
      </div>

      {message && (
        <div role={message.kind === "error" ? "alert" : "status"} data-testid="hub-message" className={`rounded-lg border px-4 py-3 text-sm ${message.kind === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-green-200 bg-green-50 text-green-800"}`}>
          {message.text}
          {message.list && message.list.length > 1 && (
            <ul className="mt-1 list-disc pl-5">
              {message.list.slice(1).map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}
        </div>
      )}

      <nav className="flex flex-wrap gap-1 border-b border-gray-200" aria-label="Editor sections">
        {tabs.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} data-testid={`hub-tab-${k}`} className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === k ? "border-navy text-navy-dark" : "border-transparent text-gray-500 hover:text-gray-800"}`}>
            {l}
          </button>
        ))}
      </nav>

      {tab === "profile" && <ProfileTab d={d} setProfile={setProfile} update={update} categories={props.categories} />}
      {tab === "hours" && <HoursTab d={d} update={update} />}
      {tab === "photos" && <PhotosTab d={d} setProfile={setProfile} update={update} upload={uploadPhoto} busy={busy === "upload"} galleryAllowed={props.sectionTypes.includes("gallery")} />}
      {tab === "sections" && <SectionsTab d={d} update={update} allowed={props.sectionTypes} />}
      {tab === "look" &&
        (props.canStyle ? (
          <LookTab d={d} update={update} templates={props.templates} />
        ) : (
          <LockedLook slug={props.slug} canUpgrade={props.canUpgrade} templates={props.templates} />
        ))}
    </div>
  );
}

type Update = (fn: (d: HubDraft) => HubDraft) => void;
type SetProfile = <K extends keyof HubDraft["profile"]>(k: K, v: HubDraft["profile"][K]) => void;

function Field({ id, text, children, hint }: { id: string; text: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <label htmlFor={id} className={label}>{text}</label>
      <div className="mt-1">{children}</div>
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

function ProfileTab({ d, setProfile, update, categories }: { d: HubDraft; setProfile: SetProfile; update: Update; categories: { slug: string; name: string }[] }) {
  const p = d.profile;
  const txt = (k: "business_name" | "tagline" | "phone" | "email" | "website_url" | "street" | "city" | "region" | "postal_code", t: string, hint?: string) => (
    <Field id={`p-${k}`} text={t} hint={hint}>
      <input id={`p-${k}`} className={input} value={p[k]} onChange={(e) => setProfile(k, e.target.value)} data-testid={`p-${k}`} />
    </Field>
  );
  const toggleCategory = (slug: string) =>
    update((x) => {
      const has = x.categories.includes(slug);
      if (!has && x.categories.length >= MAX_CATEGORIES) return x;
      return { ...x, categories: has ? x.categories.filter((c) => c !== slug) : [...x.categories, slug] };
    });
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className={`${card} space-y-4`}>
        <h2 className="font-semibold text-navy-dark">About your business</h2>
        {txt("business_name", "Business name")}
        {txt("tagline", "Tagline", "One line, shown under your name. 160 characters max.")}
        <Field id="p-about" text="About">
          <textarea id="p-about" rows={6} className={input} value={p.about} onChange={(e) => setProfile("about", e.target.value)} />
        </Field>
        <p className="text-sm text-gray-600">
          {p.veteran_owned ? "★ Shown as veteran-owned." : "Veteran-owned?"} Revalor verifies this badge — contact us to add or change it.
        </p>
        <div>
          <p className={label}>Categories <span className="font-normal text-gray-500">(up to {MAX_CATEGORIES}; the first is your main one)</span></p>
          <div className="mt-2 flex flex-wrap gap-2">
            {categories.map((c) => {
              const i = d.categories.indexOf(c.slug);
              return (
                <button key={c.slug} type="button" onClick={() => toggleCategory(c.slug)} className={`rounded-full border px-3 py-1 text-sm ${i >= 0 ? "border-navy bg-navy text-white" : "border-gray-300 text-gray-700 hover:bg-gray-50"}`}>
                  {i === 0 ? "★ " : ""}{c.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="space-y-6">
        <div className={`${card} space-y-4`}>
          <h2 className="font-semibold text-navy-dark">Contact</h2>
          {txt("phone", "Phone")}
          {txt("email", "Email")}
          {txt("website_url", "Other website (optional)")}
          {txt("street", "Street address")}
          <div className="grid grid-cols-3 gap-3">
            {txt("city", "City")}
            {txt("region", "State")}
            {txt("postal_code", "ZIP")}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={!p.show_address} onChange={(e) => setProfile("show_address", !e.target.checked)} />
            Hide my street address (show only the town — for home-based businesses)
          </label>
          <Field id="p-area" text="Areas you serve" hint="Separate places with commas, e.g. Dover, Camden, Smyrna">
            <input
              id="p-area"
              key={p.service_area.join("|")}
              className={input}
              defaultValue={p.service_area.join(", ")}
              onBlur={(e) => setProfile("service_area", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))}
            />
          </Field>
        </div>
        <div className={`${card} space-y-3`}>
          <h2 className="font-semibold text-navy-dark">Social links</h2>
          {SOCIAL_KEYS.map((k) => (
            <Field key={k} id={`s-${k}`} text={SOCIAL_LABELS[k]}>
              <input
                id={`s-${k}`}
                className={input}
                placeholder="https://"
                value={p.socials[k] ?? ""}
                onChange={(e) => setProfile("socials", { ...p.socials, [k]: e.target.value })}
              />
            </Field>
          ))}
        </div>
      </div>
    </div>
  );
}

function HoursTab({ d, update }: { d: HubDraft; update: Update }) {
  const setDay = (day: HubDay, ranges: [string, string][]) =>
    update((x) => {
      const hours = { ...x.hours };
      if (ranges.length) hours[day] = ranges;
      else delete hours[day];
      return { ...x, hours };
    });
  const copyToWeekdays = () =>
    update((x) => {
      const mon = x.hours.mon ?? [];
      const hours = { ...x.hours };
      for (const day of ["tue", "wed", "thu", "fri"] as HubDay[]) {
        if (mon.length) hours[day] = mon.map((r) => [...r] as [string, string]);
        else delete hours[day];
      }
      return { ...x, hours };
    });
  return (
    <div className={`${card} max-w-3xl`}>
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-navy-dark">Opening hours</h2>
        <button type="button" onClick={copyToWeekdays} className={smallBtn}>Copy Monday to Tue–Fri</button>
      </div>
      <div className="mt-4 divide-y divide-gray-100">
        {DAYS.map((day) => {
          const ranges = d.hours[day] ?? [];
          const open = ranges.length > 0;
          return (
            <div key={day} className="flex flex-wrap items-center gap-3 py-3">
              <label className="flex w-36 items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={open} onChange={(e) => setDay(day, e.target.checked ? [["09:00", "17:00"]] : [])} data-testid={`hours-${day}-open`} />
                {DAY_LABELS[day]}
              </label>
              {!open && <span className="text-sm text-gray-400">Closed</span>}
              {ranges.map((r, i) => (
                <span key={i} className="flex items-center gap-1 text-sm">
                  <input type="time" aria-label={`${DAY_LABELS[day]} opens`} className="rounded-md border border-gray-300 px-2 py-1" value={r[0]} onChange={(e) => setDay(day, ranges.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} data-testid={`hours-${day}-from-${i}`} />
                  –
                  <input type="time" aria-label={`${DAY_LABELS[day]} closes`} className="rounded-md border border-gray-300 px-2 py-1" value={r[1]} onChange={(e) => setDay(day, ranges.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} data-testid={`hours-${day}-to-${i}`} />
                  {i === 1 && <button type="button" onClick={() => setDay(day, [ranges[0]])} className="ml-1 text-gray-400 hover:text-red-600" aria-label="Remove second time range">✕</button>}
                </span>
              ))}
              {open && ranges.length === 1 && (
                <button type="button" onClick={() => setDay(day, [[ranges[0][0], ranges[0][1] > "12:00" ? "12:00" : ranges[0][1]], ["13:00", ranges[0][1] > "13:00" ? ranges[0][1] : "17:00"]])} className={smallBtn}>+ second time (e.g. after lunch)</button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PhotoPicker({ id, text, url, onChange, upload, busy }: { id: string; text: string; url: string; onChange: (u: string) => void; upload: (f: File) => Promise<string | null>; busy: boolean }) {
  return (
    <div className={card}>
      <p className={label}>{text}</p>
      <div className="mt-3 flex items-center gap-4">
        {url ? <img src={url} alt="" className="h-24 w-32 rounded-lg border border-gray-200 object-cover" data-testid={`${id}-img`} /> : <div className="flex h-24 w-32 items-center justify-center rounded-lg border border-dashed border-gray-300 text-xs text-gray-400">No photo</div>}
        <div className="flex flex-col gap-2">
          <label className={`${smallBtn} cursor-pointer text-center ${busy ? "pointer-events-none opacity-40" : ""}`}>
            {busy ? "Uploading…" : url ? "Replace" : "Upload"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              data-testid={`${id}-input`}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                const u = await upload(f);
                if (u) onChange(u);
              }}
            />
          </label>
          {url && <button type="button" onClick={() => onChange("")} className={smallBtn}>Remove</button>}
        </div>
      </div>
    </div>
  );
}

function PhotosTab({ d, setProfile, update, upload, busy, galleryAllowed }: { d: HubDraft; setProfile: SetProfile; update: Update; upload: (f: File) => Promise<string | null>; busy: boolean; galleryAllowed: boolean }) {
  const gi = d.sections.findIndex((s) => s.type === "gallery");
  const images = gi >= 0 ? ((d.sections[gi].content.images as { url: string; alt: string }[] | undefined) ?? []) : [];
  const setImages = (next: { url: string; alt: string }[]) =>
    update((x) => {
      const sections = [...x.sections];
      const i = sections.findIndex((s) => s.type === "gallery");
      if (i >= 0) sections[i] = { ...sections[i], content: { ...sections[i].content, images: next } };
      else sections.push({ type: "gallery", visible: true, content: { images: next } });
      return { ...x, sections };
    });
  return (
    <div className="space-y-6">
      <p className="text-sm text-gray-600">JPG, PNG or WebP, up to 5 MB each. Photos appear only after you publish.</p>
      <div className="grid gap-6 md:grid-cols-2">
        <PhotoPicker id="photo-logo" text="Logo" url={d.profile.logo_url} onChange={(u) => setProfile("logo_url", u)} upload={upload} busy={busy} />
        <PhotoPicker id="photo-hero" text="Main photo (top of your page)" url={d.profile.hero_url} onChange={(u) => setProfile("hero_url", u)} upload={upload} busy={busy} />
      </div>
      {galleryAllowed && (
        <div className={card}>
          <div className="flex items-center justify-between">
            <p className={label}>Gallery ({images.length}/{MAX_ITEMS})</p>
            <label className={`${smallBtn} cursor-pointer ${busy || images.length >= MAX_ITEMS ? "pointer-events-none opacity-40" : ""}`}>
              {busy ? "Uploading…" : "+ Add photos"}
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                data-testid="photo-gallery-input"
                onChange={async (e) => {
                  const files = [...(e.target.files ?? [])].slice(0, MAX_ITEMS - images.length);
                  e.target.value = "";
                  const added: { url: string; alt: string }[] = [];
                  for (const f of files) {
                    const u = await upload(f);
                    if (u) added.push({ url: u, alt: "" });
                  }
                  if (added.length) setImages([...images, ...added]);
                }}
              />
            </label>
          </div>
          <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {images.map((img, i) => (
              <li key={img.url} className="space-y-1">
                <img src={img.url} alt={img.alt} className="aspect-square w-full rounded-lg object-cover" data-testid="gallery-img" />
                <input className={`${input} text-xs`} placeholder="Describe the photo" value={img.alt} onChange={(e) => setImages(images.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)))} />
                <div className="flex gap-1">
                  <button type="button" disabled={i === 0} onClick={() => setImages(move(images, i, -1))} className={smallBtn} aria-label="Move left">←</button>
                  <button type="button" disabled={i === images.length - 1} onClick={() => setImages(move(images, i, 1))} className={smallBtn} aria-label="Move right">→</button>
                  <button type="button" onClick={() => setImages(images.filter((_, j) => j !== i))} className={`${smallBtn} text-red-600`}>Remove</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function move<T>(list: T[], i: number, by: number): T[] {
  const next = [...list];
  const [x] = next.splice(i, 1);
  next.splice(i + by, 0, x);
  return next;
}

const ITEM_FIELDS: Partial<Record<HubSectionType, [string, string, boolean][]>> = {
  services: [["name", "Service", false], ["description", "Short description", true]],
  faq: [["question", "Question", false], ["answer", "Answer", true]],
  testimonials: [["quote", "What they said", true], ["author", "Name (e.g. Sam, Dover)", false]],
};

function SectionsTab({ d, update, allowed }: { d: HubDraft; update: Update; allowed: HubSectionType[] }) {
  const setSection = (i: number, s: DraftSection) => update((x) => ({ ...x, sections: x.sections.map((y, j) => (j === i ? s : y)) }));
  const addable = allowed.filter((t) => t !== "gallery" || !d.sections.some((s) => s.type === "gallery"));
  return (
    <div className="max-w-3xl space-y-4">
      {d.sections.length === 0 && <p className="text-sm text-gray-500">No sections yet. Add one below.</p>}
      {d.sections.map((s, i) => {
        const fields = ITEM_FIELDS[s.type];
        const items = (s.content.items as Record<string, string>[] | undefined) ?? [];
        const setContent = (c: Record<string, unknown>) => setSection(i, { ...s, content: { ...s.content, ...c } });
        return (
          <div key={i} className={`${card} ${s.visible ? "" : "opacity-60"}`} data-testid={`section-${s.type}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-navy-dark">{SECTION_LABELS[s.type]}{!s.visible && " (hidden)"}</p>
              <div className="flex gap-1">
                <button type="button" disabled={i === 0} onClick={() => update((x) => ({ ...x, sections: move(x.sections, i, -1) }))} className={smallBtn} aria-label="Move up">↑</button>
                <button type="button" disabled={i === d.sections.length - 1} onClick={() => update((x) => ({ ...x, sections: move(x.sections, i, 1) }))} className={smallBtn} aria-label="Move down">↓</button>
                <button type="button" onClick={() => setSection(i, { ...s, visible: !s.visible })} className={smallBtn}>{s.visible ? "Hide" : "Show"}</button>
                <button type="button" onClick={() => update((x) => ({ ...x, sections: x.sections.filter((_, j) => j !== i) }))} className={`${smallBtn} text-red-600`}>Delete</button>
              </div>
            </div>
            <div className="mt-3 space-y-3">
              <input className={input} placeholder={`Heading (default: ${SECTION_LABELS[s.type]})`} value={(s.content.title as string) ?? ""} onChange={(e) => setContent({ title: e.target.value })} />
              {s.type === "gallery" && <p className="text-sm text-gray-500">Add and arrange gallery photos in the Photos tab.</p>}
              {s.type === "cta" && (
                <>
                  <textarea rows={2} className={input} placeholder="Short message, e.g. Free estimates — call today." value={(s.content.text as string) ?? ""} onChange={(e) => setContent({ text: e.target.value })} />
                  <input className={input} placeholder="Button text (default: Call now)" value={(s.content.button_label as string) ?? ""} onChange={(e) => setContent({ button_label: e.target.value })} />
                </>
              )}
              {fields && (
                <>
                  {items.map((it, k) => (
                    <div key={k} className="flex gap-2 rounded-lg bg-gray-50 p-3">
                      <div className="flex-1 space-y-2">
                        {fields.map(([key, ph, long]) =>
                          long ? (
                            <textarea key={key} rows={2} className={input} placeholder={ph} value={it[key] ?? ""} onChange={(e) => setContent({ items: items.map((x, j) => (j === k ? { ...x, [key]: e.target.value } : x)) })} />
                          ) : (
                            <input key={key} className={input} placeholder={ph} value={it[key] ?? ""} onChange={(e) => setContent({ items: items.map((x, j) => (j === k ? { ...x, [key]: e.target.value } : x)) })} />
                          ),
                        )}
                      </div>
                      <button type="button" onClick={() => setContent({ items: items.filter((_, j) => j !== k) })} className="self-start text-gray-400 hover:text-red-600" aria-label="Remove item">✕</button>
                    </div>
                  ))}
                  {items.length < MAX_ITEMS && (
                    <button type="button" onClick={() => setContent({ items: [...items, {}] })} className={smallBtn}>+ Add</button>
                  )}
                </>
              )}
            </div>
          </div>
        );
      })}
      {addable.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-gray-600">Add a section:</span>
          {addable.map((t) => (
            <button key={t} type="button" onClick={() => update((x) => ({ ...x, sections: [...x.sections, { type: t, visible: true, content: t === "gallery" ? { images: [] } : {} }] }))} className={smallBtn}>
              + {SECTION_LABELS[t]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Free listings: see your own page in a paid look. Nothing here changes or saves anything. */
function LockedLook({ slug, canUpgrade, templates }: { slug: string; canUpgrade: boolean; templates: TemplateOption[] }) {
  return (
    <div className="space-y-6" data-testid="hub-look-locked">
      <div className={card}>
        <h2 className="font-semibold text-navy-dark">Make your page look like your business</h2>
        <p className="mt-1 text-sm text-gray-600">
          Free listings use the Standard look. Paid plans let you pick a layout and your own colours. Choose any option below to see your page
          wearing it. It&apos;s only a preview: your live page doesn&apos;t change.
        </p>
        <div className="mt-3 flex flex-wrap gap-4 text-sm font-semibold">
          <a href={`/hub-preview/${slug}?view=profile`} target="_blank" rel="noopener noreferrer" className="text-navy underline">See your Standard page</a>
          {canUpgrade && <a href="#hub-upgrade" className="text-navy underline" data-testid="hub-look-upgrade">Upgrade to use a paid look</a>}
        </div>
      </div>
      {templates.map((t) => (
        <div key={t.key} className={card}>
          <p className="font-semibold text-navy-dark">{t.label}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {t.themes.map((th) => (
              <a key={th.key} href={`/hub-preview/${slug}?view=profile&template=${t.key}&preset=${th.key}`} target="_blank" rel="noopener noreferrer" className="flex min-h-[44px] items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm hover:bg-gray-50" data-testid={`hub-look-try-${t.key}-${th.key}`}>
                <span className="h-5 w-5 rounded-full" style={{ background: th.brand }} />
                <span className="h-5 w-5 rounded-full" style={{ background: th.accent }} />
                Preview {th.label}
              </a>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function LookTab({ d, update, templates }: { d: HubDraft; update: Update; templates: TemplateOption[] }) {
  return (
    <div className="space-y-6">
      <p className="text-sm text-gray-600">Pick a layout and one of its colour themes. Use Preview to see it with your content.</p>
      {templates.map((t) => (
        <div key={t.key} className={`${card} ${d.template_key === t.key ? "ring-2 ring-navy" : ""}`}>
          <label className="flex items-center gap-2 font-semibold text-navy-dark">
            <input type="radio" name="template" checked={d.template_key === t.key} onChange={() => update((x) => ({ ...x, template_key: t.key as HubDraft["template_key"], theme: { preset: t.themes[0].key } }))} />
            {t.label}
          </label>
          <div className="mt-3 flex flex-wrap gap-3">
            {t.themes.map((th) => {
              const on = d.template_key === t.key && d.theme.preset === th.key;
              return (
                <button key={th.key} type="button" onClick={() => update((x) => ({ ...x, template_key: t.key as HubDraft["template_key"], theme: { preset: th.key } }))} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${on ? "border-navy bg-blue-50" : "border-gray-200 hover:bg-gray-50"}`} aria-pressed={on}>
                  <span className="h-5 w-5 rounded-full" style={{ background: th.brand }} />
                  <span className="h-5 w-5 rounded-full" style={{ background: th.accent }} />
                  {th.label}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
