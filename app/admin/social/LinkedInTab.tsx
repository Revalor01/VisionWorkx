"use client";

import { useEffect, useRef, useState } from "react";
import { createBrowserClient } from "@/lib/supabase-browser";
import type { LinkedInPost, LinkedInPostStatus, LinkedInProduct, SocialBrand, SocialVideoAsset, SocialVideoProduct } from "@/lib/database.types";
import HelpButton, { HelpStep } from "./HelpButton";
import LinkedInAutomationPanel from "./LinkedInAutomationPanel";
import LinkedInLessonsPanel from "./LinkedInLessonsPanel";
import { AUTOMATION_DEFAULTS, automationActive, nextSlots, type LinkedInAutomation } from "@/lib/social/linkedinAutomation";
import { FEED_WINDOW_MS } from "@/lib/social/linkedinFeed";
import { LINKEDIN_POST_TYPES, POST_TYPE_LABEL, rotationType, rotationWeek, type LinkedInPostType } from "@/lib/social/linkedinRotation";

const STATUS_STYLE: Record<LinkedInPostStatus, string> = {
  draft: "bg-slate-100 text-slate-600",
  approved: "bg-sky-100 text-sky-700",
  posted: "bg-green-100 text-green-700",
};

const PRODUCT_LABEL: Record<LinkedInProduct, string> = {
  visionworkx: "VisionWorkx Modules",
  proactive: "Proactive",
  revalor_consulting: "Revalor Consulting",
  revalor_hub: "Revalor Hub",
  revalor: "Revalor Company Wide",
};

// Covers Media Studio's full product matrix (wider than LinkedInProduct
// above, which only covers what a LinkedIn post itself can be about) -
// used to label a video option by what it's actually of, since that's
// unrelated to which brand identity it was generated/imported under.
const VIDEO_PRODUCT_LABEL: Record<SocialVideoProduct, string> = {
  visionworkx: "VisionWorkx",
  proactive: "Proactive",
  revalor_consulting: "Revalor Consulting",
  revalor_hub: "Revalor Hub",
  chorebit: "Chorebit",
  feelflow: "FeelFlow",
  mindbit: "MindBit",
  sanctum: "Sanctum",
  revalor: "Revalor (company-wide)",
};

const IMPORTED_FILENAME_PREFIX = "Imported: ";

// "Goal" choices for the guide panel. The value is the CTA phrasing sent to
// the generator; an empty value means no specific CTA. Ignored on insight
// posts (they stay pure value).
const CTA_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "No specific call to action" },
  { value: "sign up and start using it", label: "Sign up / start the plan" },
  { value: "book a call or a workflow review", label: "Book a call" },
  { value: "visit the product page to learn more", label: "Learn more (visit the page)" },
];

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

// <input type="datetime-local"> wants local "YYYY-MM-DDTHH:mm" with no zone.
function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Default suggestion: next Tuesday 9:00am local (the weekly LinkedIn slot).
function nextTuesdayNine(): string {
  const now = new Date();
  const d = new Date(now);
  d.setHours(9, 0, 0, 0);
  let add = (2 - d.getDay() + 7) % 7; // days until Tuesday (0 = today)
  if (add === 0 && now >= d) add = 7; // today's 9am already passed
  d.setDate(d.getDate() + add);
  return toLocalInput(d);
}

// Two imports (or two generations) of the same product otherwise look
// identical in a dropdown - the uploaded filename (studio-import/route.ts
// stashes it in notes, prefixed) plus a timestamp is enough to tell them
// apart even for older rows made before that filename capture existed.
function videoOptionLabel(v: SocialVideoAsset): string {
  const product = v.studio_product ? VIDEO_PRODUCT_LABEL[v.studio_product] : "Video";
  const filename = v.notes?.startsWith(IMPORTED_FILENAME_PREFIX) ? v.notes.slice(IMPORTED_FILENAME_PREFIX.length) : null;
  const when = new Date(v.created_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return filename ? `${filename} — ${product} (${when})` : `${product} — ${when}`;
}

export default function LinkedInTab({
  brands,
  posts,
  setPosts,
  videoAssets,
  setVideoAssets,
}: {
  brands: SocialBrand[];
  posts: LinkedInPost[];
  setPosts: React.Dispatch<React.SetStateAction<LinkedInPost[]>>;
  videoAssets: SocialVideoAsset[];
  setVideoAssets: React.Dispatch<React.SetStateAction<SocialVideoAsset[]>>;
}) {
  const [topic, setTopic] = useState("");
  const [product, setProduct] = useState<LinkedInProduct>("visionworkx");
  const [postType, setPostType] = useState<LinkedInPostType | "auto">("auto");
  // "Guide this post": optional brief the operator fills in before generating.
  const [showGuide, setShowGuide] = useState(false);
  const [goal, setGoal] = useState("");
  const [angle, setAngle] = useState("");
  const [audience, setAudience] = useState("");
  const [hasVideo, setHasVideo] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [automation, setAutomation] = useState<{ settings: LinkedInAutomation; active: boolean }>({
    settings: AUTOMATION_DEFAULTS,
    active: automationActive(AUTOMATION_DEFAULTS, 0),
  });
  const [automationError, setAutomationError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/social/linkedin/automation")
      .then((res) => res.json().then((body) => ({ ok: res.ok, body })))
      .then(({ ok, body }) => {
        if (cancelled) return;
        if (ok) setAutomation({ settings: body.settings, active: body.active });
        else setAutomationError(body.error ?? "Couldn't load the automation settings");
      })
      .catch((e) => !cancelled && setAutomationError((e as Error).message));
    return () => {
      cancelled = true;
    };
  }, []);

  // Default for each card's Schedule picker: the next free slot for the cadence.
  const takenTimes = posts.filter((p) => p.status !== "draft").map((p) => p.scheduled_at ?? p.posted_at);
  const [mountedAt] = useState(() => Date.now());
  const nextSlot = nextSlots(automation.settings.cadence, new Date(mountedAt), 1, takenTimes)[0];
  const defaultSlot = nextSlot ? toLocalInput(nextSlot) : nextTuesdayNine();
  // "Auto" writes whatever the rotation calls for in the week of the next free slot.
  const slotDate = nextSlot ?? new Date(defaultSlot);
  const slotType = rotationType(slotDate);
  const slotWeek = rotationWeek(slotDate);

  // Any Media Studio video (generated or imported) is fair game here,
  // regardless of which brand identity it was filed under - Studio's
  // "Brand identity" is a voice/tone setting for AI generation, not a
  // gate on which videos are usable for LinkedIn. What actually matters
  // is studio_product, shown in the option label below so the right one
  // is easy to pick.
  const readyVideos = videoAssets.filter((v) => v.origin === "studio" && v.status === "ready");

  async function generatePost() {
    setGenerating(true);
    setError("");
    try {
      const brief =
        showGuide && (goal || angle.trim() || audience.trim() || hasVideo)
          ? { goal: goal || undefined, angle: angle.trim() || undefined, audience: audience.trim() || undefined, hasVideo }
          : undefined;
      const res = await fetch("/api/social/linkedin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: topic.trim() || undefined, product, postType: postType === "auto" ? slotType : postType, brief }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setPosts((prev) => [body.post, ...prev]);
      setTopic("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div>
      <div className="bg-white border-2 border-[#B8860B] rounded-xl p-5 mb-6">
        <div className="flex items-center gap-2 mb-1">
          <h2 className="text-lg font-semibold text-[#1A3A5C]">LinkedIn — Revalor LLC</h2>
          <HelpButton title="How to use LinkedIn">
            <HelpStep n={1}>
              Pick a <strong className="text-[#1A3A5C]">Product</strong> (VisionWorkx Modules / Proactive / Revalor
              Consulting / Revalor Company Wide) and a <strong className="text-[#1A3A5C]">Post type</strong>, optionally
              type a topic, and click <strong className="text-[#1A3A5C]">Generate Post</strong>. Claude writes a draft in
              your founder voice. Open <strong className="text-[#1A3A5C]">Guide this post</strong> to aim it — goal/CTA,
              audience, angle, and whether it&apos;ll carry a video. <strong className="text-[#1A3A5C]">Auto</strong> follows the 4-week rotation: week 1
              and 3 are pure-value business tips (no pitch), week 2 is a product story, week 4 is one promotion.
            </HelpStep>
            <HelpStep n={2}>
              Edit the Hook/Caption/Hashtags directly in the card, then click{" "}
              <strong className="text-[#1A3A5C]">Save edits</strong>.
            </HelpStep>
            <HelpStep n={3}>
              Optionally attach a video: pick one from the dropdown (any <strong>Ready</strong> Media Studio
              video — generated or imported, from any brand — shows up here, labeled by product) or click{" "}
              <strong className="text-[#1A3A5C]">Generate video</strong> to make a fresh one for this post.
            </HelpStep>
            <HelpStep n={4}>
              Click <strong className="text-[#1A3A5C]">Approve</strong> once it&apos;s ready to post.
            </HelpStep>
            <HelpStep n={5}>
              To post it automatically, pick a date and time and click{" "}
              <strong className="text-[#1A3A5C]">Schedule</strong>. When that time arrives, Zapier picks it up
              (within about 15 minutes) and posts the hook, caption, a link to the product&apos;s page, the hashtags and the
              image (if you uploaded one) to the Revalor LLC company page (not your personal profile), whatever the product.
              Clicks on that link show up on the Performance tab. Videos aren&apos;t sent, so post those yourself. It&apos;s marked posted on its
              own about 30 minutes later. Click <strong className="text-[#1A3A5C]">Unschedule</strong> any time
              before then to stop it.
            </HelpStep>
            <HelpStep n={6}>
              <strong className="text-[#1A3A5C]">Automation</strong> (box above the posts): the On / Paused button stops or
              starts sending to the Revalor LLC page. <strong className="text-[#1A3A5C]">How often</strong> sets the slots
              (weekly, twice a week, every other week), <strong className="text-[#1A3A5C]">Run for</strong> sets an end date
              after which it stops on its own, and <strong className="text-[#1A3A5C]">Fill open slots</strong> schedules your
              approved posts into the next free slots. Scheduled posts also show on the Calendar tab.
            </HelpStep>
            <HelpStep n={7}>
              Or post it yourself: click <strong className="text-[#1A3A5C]">Copy caption + hashtags</strong> (it also
              includes the product&apos;s tracked link, so clicks still show on Performance), paste it into LinkedIn,
              attach your video if you have one, then come back and click <strong className="text-[#1A3A5C]">Mark as posted</strong>.
            </HelpStep>
          </HelpButton>
        </div>
        <p className="text-sm text-slate-500 mb-4">
          Nothing goes out until you approve a post. Then either schedule it (Zapier posts it to the Revalor LLC company
          page at that time; your personal profile is switched off) or copy it and post it on LinkedIn yourself.
        </p>
        {error && <div className="mb-3 p-2 rounded-lg bg-red-100 border border-red-300 text-red-700 text-sm">{error}</div>}
        <div className="flex gap-3 items-center">
          <select
            value={product}
            onChange={(e) => setProduct(e.target.value as LinkedInProduct)}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
          >
            <option value="visionworkx">VisionWorkx Modules</option>
            <option value="proactive">Proactive</option>
            <option value="revalor_consulting">Revalor Consulting</option>
            <option value="revalor_hub">Revalor Hub</option>
            <option value="revalor">Revalor Company Wide</option>
          </select>
          <select
            value={postType}
            onChange={(e) => setPostType(e.target.value as LinkedInPostType | "auto")}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
            title="Revalor's 4-week rotation: insight, product story, insight, promotion"
          >
            <option value="auto">Auto: {POST_TYPE_LABEL[slotType].split(" (")[0]} (week {slotWeek} of 4)</option>
            {LINKEDIN_POST_TYPES.map((t) => (
              <option key={t} value={t}>
                {POST_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Optional topic (leave blank to let Claude pick an angle)"
            className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm"
          />
          <button
            onClick={generatePost}
            disabled={generating}
            className="px-4 py-2 rounded-lg bg-[#1A3A5C] text-white text-sm font-medium hover:bg-[#15304a] transition-colors disabled:opacity-50"
          >
            {generating ? "Generating…" : "Generate Post"}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="mt-3 text-xs font-medium text-sky-700 hover:underline"
        >
          {showGuide ? "Hide guide" : "Guide this post (optional)"}
        </button>

        {showGuide && (
          <div className="mt-3 border border-slate-200 rounded-lg p-4 bg-slate-50 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="block text-xs font-medium text-slate-500 mb-1">Goal / call to action</span>
              <select
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
              >
                {CTA_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              {goal && (postType === "auto" ? slotType : postType) === "insight" && (
                <span className="block text-[11px] text-amber-700 mt-1">Insight posts stay pure value — the CTA is skipped.</span>
              )}
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-slate-500 mb-1">Audience (who it&apos;s for)</span>
              <input
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                placeholder="e.g. founders, contractors, small-business owners"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="block text-xs font-medium text-slate-500 mb-1">Angle (what to emphasise)</span>
              <input
                value={angle}
                onChange={(e) => setAngle(e.target.value)}
                placeholder="e.g. the Collaborator AI coach, booking without a developer"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </label>
            <label className="flex items-center gap-2 sm:col-span-2 text-sm text-slate-700">
              <input type="checkbox" checked={hasVideo} onChange={(e) => setHasVideo(e.target.checked)} />
              This post will include a video walkthrough (write it to sit above a video)
            </label>
          </div>
        )}
      </div>

      <LinkedInAutomationPanel
        settings={automation.settings}
        active={automation.active}
        loadError={automationError}
        onSaved={(settings, active) => setAutomation({ settings, active })}
        posts={posts}
        setPosts={setPosts}
      />

      {posts.length === 0 ? (
        <div className="bg-white border border-dashed border-[#B8860B] rounded-xl p-10 text-center text-slate-400 text-sm">
          No LinkedIn posts yet.
        </div>
      ) : (
        <div className="space-y-3">
          {posts.map((p) => (
            <PostCard
              key={p.id}
              post={p}
              setPosts={setPosts}
              readyVideos={readyVideos}
              setVideoAssets={setVideoAssets}
              defaultSlot={defaultSlot}
              automationOn={automation.active}
            />
          ))}
        </div>
      )}

      <LinkedInLessonsPanel />
    </div>
  );
}

function PostCard({
  post,
  setPosts,
  readyVideos,
  setVideoAssets,
  defaultSlot,
  automationOn,
}: {
  defaultSlot: string;
  automationOn: boolean;
  post: LinkedInPost;
  setPosts: React.Dispatch<React.SetStateAction<LinkedInPost[]>>;
  readyVideos: SocialVideoAsset[];
  setVideoAssets: React.Dispatch<React.SetStateAction<SocialVideoAsset[]>>;
}) {
  const [hook, setHook] = useState(post.hook ?? "");
  const [caption, setCaption] = useState(post.caption);
  const [hashtags, setHashtags] = useState(post.hashtags.join(", "));
  const [saving, setSaving] = useState(false);
  const [generatingVideo, setGeneratingVideo] = useState(false);
  const [videoError, setVideoError] = useState("");
  const [copied, setCopied] = useState(false);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [videoPreviewLoading, setVideoPreviewLoading] = useState(false);
  const [scheduleAt, setScheduleAt] = useState(() => (post.scheduled_at ? toLocalInput(new Date(post.scheduled_at)) : defaultSlot));
  const [scheduleError, setScheduleError] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState("");
  const imageInputRef = useRef<HTMLInputElement>(null);

  // Load a short-lived preview link whenever the post's image changes.
  useEffect(() => {
    if (!post.image_path) return;
    let cancelled = false;
    fetch(`/api/social/linkedin/${post.id}/image-url`)
      .then((res) => res.json().then((body) => ({ ok: res.ok, body })))
      .then(({ ok, body }) => {
        if (cancelled) return;
        if (ok) setImageUrl(body.url);
        else setImageError(body.error ?? "Couldn't load the image");
      })
      .catch((err) => !cancelled && setImageError((err as Error).message));
    return () => {
      cancelled = true;
    };
  }, [post.id, post.image_path]);

  async function uploadImage(file: File) {
    setImageError("");
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      setImageError("Use a JPG or PNG image");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setImageError("Image must be 5 MB or smaller");
      return;
    }
    setUploadingImage(true);
    try {
      const res = await fetch(`/api/social/linkedin/${post.id}/image-upload-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contentType: file.type, size: file.size }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      const { error: uploadError } = await createBrowserClient()
        .storage.from("social-content-images")
        .uploadToSignedUrl(body.path, body.uploadToken, file, { contentType: file.type });
      if (uploadError) throw new Error(uploadError.message);
      setImageUrl(null);
      await save({ imagePath: body.path });
    } catch (err) {
      setImageError((err as Error).message);
    } finally {
      setUploadingImage(false);
      if (imageInputRef.current) imageInputRef.current.value = "";
    }
  }

  async function removeImage() {
    setImageError("");
    try {
      await save({ imagePath: null });
      setImageUrl(null);
    } catch (err) {
      setImageError((err as Error).message);
    }
  }
  // Captured once per mount (render must stay pure); good enough for a badge.
  const [renderedAt] = useState(() => Date.now());
  const scheduledDue = post.status === "approved" && !!post.scheduled_at && new Date(post.scheduled_at).getTime() <= renderedAt;
  // Due more than the feed's 48h window ago and never sent (e.g. paused meanwhile).
  const missed = scheduledDue && new Date(post.scheduled_at!).getTime() < renderedAt - FEED_WINDOW_MS;

  const dirty = hook !== (post.hook ?? "") || caption !== post.caption || hashtags !== post.hashtags.join(", ");

  async function save(patch: Partial<{ hook: string; caption: string; hashtags: string[]; status: LinkedInPostStatus; videoAssetId: string | null; scheduledAt: string | null; imagePath: string | null }>) {
    setSaving(true);
    setScheduleError("");
    try {
      const res = await fetch(`/api/social/linkedin/${post.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setPosts((prev) => prev.map((p) => (p.id === post.id ? body.post : p)));
    } catch (err) {
      if (patch.scheduledAt !== undefined) setScheduleError((err as Error).message);
      else throw err;
    } finally {
      setSaving(false);
    }
  }

  function schedule() {
    const t = new Date(scheduleAt);
    if (!scheduleAt || Number.isNaN(t.getTime())) {
      setScheduleError("Pick a date and time");
      return;
    }
    if (t.getTime() < Date.now() - 60_000) {
      setScheduleError("That time has already passed");
      return;
    }
    void save({ scheduledAt: t.toISOString() });
  }

  async function generateVideo() {
    setGeneratingVideo(true);
    setVideoError("");
    try {
      const res = await fetch(`/api/social/linkedin/${post.id}/generate-video`, { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setVideoAssets((prev) => [body.asset, ...prev]);
      setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, video_asset_id: body.asset.id } : p)));

      for (let attempt = 0; attempt < 90; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 4000));
        const pollRes = await fetch(`/api/social/video-assets/${body.asset.id}`);
        const pollBody = await pollRes.json();
        if (!pollRes.ok) throw new Error(pollBody.error ?? `HTTP ${pollRes.status}`);
        setVideoAssets((prev) => prev.map((v) => (v.id === pollBody.asset.id ? pollBody.asset : v)));
        if (pollBody.asset.status === "ready") return;
        if (pollBody.asset.status === "failed") throw new Error(pollBody.asset.notes || "Video generation failed");
      }
      throw new Error("Still generating after several minutes — check the Video tab shortly");
    } catch (err) {
      setVideoError((err as Error).message);
    } finally {
      setGeneratingVideo(false);
    }
  }

  async function toggleVideoPreview() {
    if (videoPreviewUrl) {
      setVideoPreviewUrl(null);
      return;
    }
    if (!post.video_asset_id) return;
    const selectedAsset = readyVideos.find((v) => v.id === post.video_asset_id);
    const which = selectedAsset?.final_path ? "final" : "raw";
    setVideoPreviewLoading(true);
    setVideoError("");
    try {
      const res = await fetch(`/api/social/video-assets/${post.video_asset_id}/preview-url?which=${which}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setVideoPreviewUrl(body.url);
    } catch (err) {
      setVideoError((err as Error).message);
    } finally {
      setVideoPreviewLoading(false);
    }
  }

  async function copyCaption() {
    // Prefer the server's full post text, which appends this post's tracked
    // product link (the same /go link a scheduled post gets) so a hand-posted
    // post carries the link and its clicks count. Fall back to the local
    // caption + hashtags if that call fails.
    const localFallback = () =>
      hashtags.trim() ? `${caption}\n\n${hashtags.split(",").map((h) => `#${h.trim()}`).join(" ")}` : caption;
    const textPromise = fetch(`/api/social/linkedin/${post.id}/share-text`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        return String(body.text);
      })
      .catch(() => localFallback());
    try {
      // Hand the promise to ClipboardItem so the copy keeps the click's user
      // gesture across the await (Chrome); writeText after an await can be
      // blocked. Older browsers: resolve first, then writeText.
      if (typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([
          new ClipboardItem({ "text/plain": textPromise.then((t) => new Blob([t], { type: "text/plain" })) }),
        ]);
      } else {
        await navigator.clipboard.writeText(await textPromise);
      }
    } catch {
      await navigator.clipboard.writeText(localFallback());
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="bg-white border-2 border-[#B8860B] rounded-xl p-4">
      <div className="flex justify-between items-start mb-2">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
            {PRODUCT_LABEL[post.product]}
          </span>
          <span className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full ${STATUS_STYLE[post.status]}`}>
            {post.status}
          </span>
          {post.status === "approved" && post.scheduled_at && (
            <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
              {missed
                ? "Missed: reschedule"
                : !automationOn
                  ? `Paused · ${formatWhen(post.scheduled_at)}`
                  : scheduledDue
                    ? "Sending via Zapier"
                    : `Scheduled · ${formatWhen(post.scheduled_at)}`}
            </span>
          )}
        </div>
        <button
          onClick={() => fetch(`/api/social/linkedin/${post.id}`, { method: "DELETE" }).then(() => setPosts((prev) => prev.filter((p) => p.id !== post.id)))}
          className="text-xs text-red-600 hover:underline"
        >
          Delete
        </button>
      </div>

      <label className="block text-xs font-medium text-slate-500 mb-1">Hook (first line, shown before &quot;see more&quot;)</label>
      <input
        value={hook}
        onChange={(e) => setHook(e.target.value)}
        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm mb-3 font-medium"
      />

      <label className="block text-xs font-medium text-slate-500 mb-1">Caption</label>
      <textarea
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        rows={8}
        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm mb-3 whitespace-pre-wrap"
      />

      <label className="block text-xs font-medium text-slate-500 mb-1">Hashtags (comma-separated)</label>
      <input
        value={hashtags}
        onChange={(e) => setHashtags(e.target.value)}
        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm mb-3"
      />

      {dirty && (
        <button
          onClick={() => save({ hook, caption, hashtags: hashtags.split(",").map((h) => h.trim()).filter(Boolean) })}
          disabled={saving}
          className="text-xs font-medium text-sky-700 hover:underline mb-3 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save edits"}
        </button>
      )}

      <div className="mb-3">
        <label className="text-xs text-slate-500 mr-2">Image (optional, posted with scheduled posts):</label>
        <input
          ref={imageInputRef}
          type="file"
          accept="image/jpeg,image/png"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void uploadImage(f);
          }}
        />
        <button
          onClick={() => imageInputRef.current?.click()}
          disabled={uploadingImage || saving}
          className="text-xs font-medium text-sky-600 hover:underline disabled:opacity-50"
        >
          {uploadingImage ? "Uploading…" : post.image_path ? "Replace image" : "Upload image"}
        </button>
        {post.image_path && (
          <button
            onClick={removeImage}
            disabled={uploadingImage || saving}
            className="ml-2 text-xs font-medium text-red-600 hover:underline disabled:opacity-50"
          >
            Remove image
          </button>
        )}
        {imageError && <p className="text-xs text-red-600 mt-1">{imageError}</p>}
        {post.image_path && imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed storage URL
          <img src={imageUrl} alt="LinkedIn post image" className="mt-2 w-full max-w-sm rounded-lg border border-slate-200" />
        )}
      </div>

      <div className="mb-3">
        <label className="text-xs text-slate-500 mr-2">Video (optional, post videos yourself):</label>
        <select
          value={post.video_asset_id ?? ""}
          onChange={(e) => {
            setVideoPreviewUrl(null);
            save({ videoAssetId: e.target.value || null });
          }}
          className="text-xs border border-slate-300 rounded-lg px-2 py-1"
        >
          <option value="">— none —</option>
          {readyVideos.map((v) => (
            <option key={v.id} value={v.id}>{videoOptionLabel(v)}</option>
          ))}
        </select>
        {post.video_asset_id && (
          <button
            onClick={toggleVideoPreview}
            disabled={videoPreviewLoading}
            className="ml-2 text-xs font-medium text-sky-600 hover:underline disabled:opacity-50"
          >
            {videoPreviewLoading ? "Loading…" : videoPreviewUrl ? "Hide preview" : "Preview video"}
          </button>
        )}
        <button
          onClick={generateVideo}
          disabled={generatingVideo}
          className="ml-2 text-xs font-medium text-purple-600 hover:underline disabled:opacity-50"
        >
          {generatingVideo ? "Generating… (usually 2-4 min)" : "Generate video"}
        </button>
        {videoError && <p className="text-xs text-red-600 mt-1">{videoError}</p>}
        {videoPreviewUrl && (
          <video controls src={videoPreviewUrl} className="mt-2 w-full max-w-sm rounded-lg bg-black" />
        )}
      </div>

      {post.status === "approved" && (
        <div className="mb-3 flex items-center gap-2 flex-wrap">
          {post.scheduled_at ? (
            <>
              <span className="text-xs text-slate-600">
                {missed
                  ? `Was due ${formatWhen(post.scheduled_at)} but never went out. Unschedule, then pick a new time.`
                  : !automationOn
                    ? `Automation is paused. This goes out once you turn it back on (if it's not more than 48 hours late).`
                    : scheduledDue
                      ? `Due ${formatWhen(post.scheduled_at)}. Zapier posts it to both accounts within about 15 minutes.`
                      : `Goes out ${formatWhen(post.scheduled_at)} to both accounts via Zapier.`}
              </span>
              <button
                onClick={() => save({ scheduledAt: null })}
                disabled={saving}
                className="text-xs font-medium text-red-600 hover:underline disabled:opacity-50"
              >
                Unschedule
              </button>
            </>
          ) : (
            <>
              <label className="text-xs text-slate-500">Post automatically at:</label>
              <input
                type="datetime-local"
                value={scheduleAt}
                onChange={(e) => setScheduleAt(e.target.value)}
                className="text-xs border border-slate-300 rounded-lg px-2 py-1"
              />
              <button
                onClick={schedule}
                disabled={saving || dirty}
                title={dirty ? "Save your edits first" : undefined}
                className="text-xs font-medium text-amber-700 hover:underline disabled:opacity-50"
              >
                {saving ? "Saving…" : "Schedule"}
              </button>
            </>
          )}
          {scheduleError && <p className="w-full text-xs text-red-600">{scheduleError}</p>}
        </div>
      )}

      <div className="flex items-center gap-3 flex-wrap">
        {post.status === "draft" && (
          <button onClick={() => save({ status: "approved" })} className="text-xs font-medium text-sky-700 hover:underline">
            Approve
          </button>
        )}
        <button onClick={copyCaption} className="text-xs font-medium text-purple-600 hover:underline">
          {copied ? "Copied!" : "Copy caption + hashtags"}
        </button>
        {post.status === "approved" && (
          <button onClick={() => save({ status: "posted" })} className="text-xs font-medium text-green-700 hover:underline">
            Mark as posted
          </button>
        )}
      </div>
    </div>
  );
}
