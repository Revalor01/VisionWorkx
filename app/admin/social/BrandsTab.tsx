"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { SocialBrand } from "@/lib/database.types";
import { FacebookIcon, InstagramIcon, TikTokIcon, YouTubeIcon } from "./PlatformIcons";
import HelpButton, { HelpStep, HelpNote } from "./HelpButton";

const BRAND_LOGOS: Record<string, string> = {
  VisionWorkx: "/visionworkx-modules-logo.png",
  "Revalor Kids": "/revalor-kids-logo.png",
  "Revalor LLC": "/revalor-logo.png",
  "Revalor Wellness": "/revalor-wellness-logo.png",
  // Mirrors lib/social/videoOutro.ts's BRAND_LOGOS — see that file's
  // comment for why these were added (Media Studio's product matrix).
  Chorebit: "/chorebit-logo.png",
  FeelFlow: "/feelflow-logo.png",
  MindBit: "/mindbit-logo.png",
  Sanctum: "/sanctum-logo.png",
  Proactive: "/proactive-logo.png",
  "Revalor Consulting": "/revalor-consulting-logo.png",
  "Revalor Hub": "/revalor-logo.png", // placeholder until a Hub logo exists
};

// Purely informational "covers" badge on VisionWorkx's card — the listed
// items are NOT merged into VisionWorkx's own social connections, they're
// separate brand rows/cards with their own accounts. Just shows at a
// glance what a post under this brand is repping, same pattern as Revalor
// Kids covering Chorebit/FeelFlow/MindBit below.
const COVERS_BY_BRAND: Record<string, { name: string; logo?: string }[]> = {
  "Revalor Kids": [
    { name: "Chorebit", logo: "/chorebit-logo.png" },
    { name: "FeelFlow", logo: "/feelflow-logo.png" },
    { name: "MindBit", logo: "/mindbit-logo.png" },
  ],
  VisionWorkx: [
    { name: "VisionWorkx", logo: "/visionworkx-modules-logo.png" },
    { name: "Revalor Kids", logo: "/revalor-kids-logo.png" },
    { name: "Revalor Wellness", logo: "/revalor-wellness-logo.png" },
  ],
};

// Explicit display order per the current brand hierarchy — Revalor LLC
// (the corporate/parent account) first, then VisionWorkx and what it
// covers, in reading order. Anything not listed here (a brand added
// later) sorts alphabetically after these.
const BRAND_ORDER = ["Revalor LLC", "VisionWorkx", "Revalor Kids", "Revalor Wellness"];

// Mirrors lib/social/connectedPlatforms.ts's SHARED_TIKTOK_BRAND_NAME — brands
// without their own TikTok connection post through this one's account instead.
// Duplicated here (rather than imported) because that helper takes a Supabase
// service client, which isn't available client-side; this only needs the name.
const SHARED_TIKTOK_BRAND_NAME = "Revalor LLC";

function sortBrands(brands: SocialBrand[]): SocialBrand[] {
  return [...brands].sort((a, b) => {
    const ai = BRAND_ORDER.indexOf(a.name);
    const bi = BRAND_ORDER.indexOf(b.name);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.name.localeCompare(b.name);
  });
}

export default function BrandsTab(props: {
  brands: SocialBrand[];
  setBrands: React.Dispatch<React.SetStateAction<SocialBrand[]>>;
}) {
  return (
    <Suspense fallback={null}>
      <BrandsTabInner {...props} />
    </Suspense>
  );
}

function BrandsTabInner({
  brands,
  setBrands,
}: {
  brands: SocialBrand[];
  setBrands: React.Dispatch<React.SetStateAction<SocialBrand[]>>;
}) {
  const searchParams = useSearchParams();
  const connectSession = searchParams.get("connectSession");
  const connectError = searchParams.get("connectError");
  const connected = searchParams.get("connected");
  const socialapiConnected = searchParams.get("socialapi_connected");
  const socialapiError = searchParams.get("socialapi_error");
  const socialapiErrorPlatformRaw = searchParams.get("socialapi_error_platform");
  const PLATFORM_LABELS: Record<string, string> = {
    instagram: "Instagram",
    tiktok: "TikTok",
    youtube: "YouTube",
    "facebook-inbox": "Facebook DM",
  };
  const socialapiErrorPlatform = socialapiErrorPlatformRaw ? (PLATFORM_LABELS[socialapiErrorPlatformRaw] ?? socialapiErrorPlatformRaw) : "Instagram";

  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<
    Record<string, { voiceNotes: string; faqDocument: string; websiteUrl: string; bannedWords: string; contentTopics: string; postingFrequencyPerDay: string; autonomyMode: string }>
  >({});
  const [saving, setSaving] = useState<string | null>(null);
  const [togglingAutonomy, setTogglingAutonomy] = useState<string | null>(null);
  const [expandedSettings, setExpandedSettings] = useState<Record<string, boolean>>({});
  const [expandedAutonomy, setExpandedAutonomy] = useState<Record<string, boolean>>({});

  function isSettingsExpanded(brand: SocialBrand) {
    return expandedSettings[brand.id] ?? false;
  }

  // Collapsed by default to save space — except a paused brand auto-expands
  // so the "needs your input" banner isn't hidden behind a click.
  function isAutonomyExpanded(brand: SocialBrand) {
    return expandedAutonomy[brand.id] ?? !!brand.autonomy_paused_at;
  }

  // Real connected-account identity (avatar + @username), keyed by
  // socialapi_account_id / socialapi_tiktok_account_id — lets a mismatch
  // (a brand pointing at another brand's real account) be caught at a
  // glance instead of only discovered after a post goes out to the wrong
  // account. Covers every SocialAPI-connected platform, not just Instagram.
  const [connectedAccounts, setConnectedAccounts] = useState<Record<string, { username: string | null; profilePictureUrl: string | null }>>({});

  useEffect(() => {
    fetch("/api/admin/social/socialapi/accounts")
      .then((r) => r.json())
      .then((body) => {
        if (!body.accounts) return;
        const map: Record<string, { username: string | null; profilePictureUrl: string | null }> = {};
        for (const a of body.accounts) {
          map[a.id] = { username: a.username, profilePictureUrl: a.profilePictureUrl };
        }
        setConnectedAccounts(map);
      })
      .catch(() => {});
  }, []);

  // The real Facebook Page each brand posts to (name, picture, ID), and whether its
  // stored access belongs to a different Page.
  const [fbPages, setFbPages] = useState<Record<string, { pageId: string; name: string | null; pictureUrl: string | null; mismatch: boolean }>>({});
  // Refetch only when a brand's Page changes (not on every settings keystroke).
  const fbKey = brands.map((b) => `${b.id}:${b.fb_page_id ?? ""}`).join(",");
  useEffect(() => {
    fetch("/api/admin/social/facebook/pages")
      .then((r) => r.json())
      .then((body) => body.pages && setFbPages(body.pages))
      .catch(() => {});
  }, [fbKey]);

  async function addBrand() {
    if (!newName.trim()) return;
    const res = await fetch("/api/social/brands", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newName.trim() }),
    });
    if (res.ok) {
      const { brand } = await res.json();
      setBrands((prev) => [...prev, brand].sort((a, b) => a.name.localeCompare(b.name)));
      setNewName("");
      setShowAddForm(false);
    }
  }

  function defaultFields(brand: SocialBrand) {
    return {
      voiceNotes: brand.voice_notes ?? "",
      faqDocument: brand.faq_document ?? "",
      websiteUrl: brand.website_url ?? "",
      bannedWords: brand.banned_words.join(", "),
      contentTopics: brand.content_topics.join(", "),
      postingFrequencyPerDay: String(brand.posting_frequency_per_day),
      autonomyMode: brand.autonomy_mode,
    };
  }

  function fieldsFor(brand: SocialBrand) {
    return editing[brand.id] ?? defaultFields(brand);
  }

  function updateField(
    brandId: string,
    field: "voiceNotes" | "faqDocument" | "websiteUrl" | "bannedWords" | "contentTopics" | "postingFrequencyPerDay" | "autonomyMode",
    value: string
  ) {
    const brand = brands.find((b) => b.id === brandId)!;
    setEditing((prev) => ({
      ...prev,
      [brandId]: { ...(prev[brandId] ?? defaultFields(brand)), [field]: value },
    }));
  }

  async function saveBrand(brand: SocialBrand) {
    const fields = fieldsFor(brand);
    setSaving(brand.id);
    try {
      const bannedWords = fields.bannedWords.split(",").map((w) => w.trim()).filter(Boolean);
      const contentTopics = fields.contentTopics.split(",").map((t) => t.trim()).filter(Boolean);
      const postingFrequencyPerDay = Math.max(1, parseInt(fields.postingFrequencyPerDay, 10) || 1);
      await fetch(`/api/social/brands/${brand.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voiceNotes: fields.voiceNotes,
          faqDocument: fields.faqDocument,
          websiteUrl: fields.websiteUrl,
          bannedWords,
          contentTopics,
          postingFrequencyPerDay,
          autonomyMode: fields.autonomyMode,
        }),
      });
      setBrands((prev) =>
        prev.map((b) =>
          b.id === brand.id
            ? {
                ...b,
                voice_notes: fields.voiceNotes,
                faq_document: fields.faqDocument,
                website_url: fields.websiteUrl || null,
                banned_words: bannedWords,
                content_topics: contentTopics,
                posting_frequency_per_day: postingFrequencyPerDay,
                autonomy_mode: fields.autonomyMode as SocialBrand["autonomy_mode"],
              }
            : b
        )
      );
    } finally {
      setSaving(null);
    }
  }

  async function toggleAutonomy(brand: SocialBrand) {
    setTogglingAutonomy(brand.id);
    try {
      const nextEnabled = !brand.autonomy_enabled;
      await fetch(`/api/social/brands/${brand.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ autonomyEnabled: nextEnabled }),
      });
      setBrands((prev) => prev.map((b) => (b.id === brand.id ? { ...b, autonomy_enabled: nextEnabled } : b)));
    } finally {
      setTogglingAutonomy(null);
    }
  }

  async function disconnectPlatform(brand: SocialBrand, platform: "facebook" | "instagram" | "tiktok" | "youtube", label: string) {
    if (!confirm(`Disconnect ${label} from ${brand.name}? Posting to ${label} (including autonomous posts) will stop until it's reconnected.`)) return;
    await fetch(`/api/social/brands/${brand.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ disconnectPlatform: platform }),
    });
    setBrands((prev) =>
      prev.map((b) => {
        if (b.id !== brand.id) return b;
        if (platform === "facebook") return { ...b, fb_page_id: null };
        if (platform === "instagram") return { ...b, socialapi_account_id: null };
        if (platform === "tiktok") return { ...b, socialapi_tiktok_account_id: null };
        return { ...b, socialapi_youtube_account_id: null };
      })
    );
  }

  async function resumeAutonomy(brand: SocialBrand) {
    setTogglingAutonomy(brand.id);
    try {
      await fetch(`/api/social/brands/${brand.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeAutonomy: true }),
      });
      setBrands((prev) => prev.map((b) => (b.id === brand.id ? { ...b, autonomy_paused_at: null, autonomy_paused_reason: null } : b)));
    } finally {
      setTogglingAutonomy(null);
    }
  }

  async function pauseAllAutonomy() {
    setTogglingAutonomy("all");
    try {
      await Promise.all(
        brands
          .filter((b) => b.autonomy_enabled)
          .map((b) =>
            fetch(`/api/social/brands/${b.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ autonomyEnabled: false }),
            })
          )
      );
      setBrands((prev) => prev.map((b) => ({ ...b, autonomy_enabled: false })));
    } finally {
      setTogglingAutonomy(null);
    }
  }

  return (
    <div>
      {connected && (
        <div className="mb-4 p-3 rounded-xl bg-green-100 border border-green-300 text-green-700 text-sm">
          Connected Facebook Page &ldquo;{connected}&rdquo; successfully.
        </div>
      )}
      {connectError && (
        <div className="mb-4 p-3 rounded-xl bg-red-100 border border-red-300 text-red-700 text-sm">
          Facebook connection failed ({connectError}). Try again from the brand card below.
        </div>
      )}
      {socialapiConnected && (
        <div className="mb-4 p-3 rounded-xl bg-green-100 border border-green-300 text-green-700 text-sm">
          Instagram account connected successfully.
        </div>
      )}
      {socialapiError && (
        <div className="mb-4 p-3 rounded-xl bg-red-100 border border-red-300 text-red-700 text-sm">
          {socialapiErrorPlatform} connection failed ({socialapiError}). Try again from the brand card below.
        </div>
      )}
      {connectSession && <ConnectPicker sessionId={connectSession} brands={brands} setBrands={setBrands} />}

      <div className="flex justify-between items-center mb-4">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold text-[#1A3A5C]">Brands</h2>
          <HelpButton title="How to use Brands">
            <HelpStep n={1}>
              Click <strong className="text-[#1A3A5C]">+ Add Brand</strong> to create a new account identity (e.g.
              VisionWorkx, Revalor Kids). A brand&apos;s name is linked to its real connected platform accounts —
              avoid renaming an existing one, it can break the connection.
            </HelpStep>
            <HelpStep n={2}>
              On each brand card, click <strong className="text-[#1A3A5C]">Connect</strong> under Facebook,
              Instagram, TikTok, or YouTube to link that platform. Facebook walks you through picking a Page;
              Instagram/TikTok/YouTube connect through SocialAPI.ai.
            </HelpStep>
            <HelpStep n={3}>
              Facebook&apos;s <strong className="text-[#1A3A5C]">Connect DMs</strong> link (next to a connected Page)
              is separate from posting — it wires that Page&apos;s DMs/comments into the Inbox tab so they can be
              auto-triaged.
            </HelpStep>
            <HelpStep n={4}>
              Expand <strong className="text-[#1A3A5C]">Settings &amp; voice</strong> to set the Website link
              (appended to Facebook posts), Brand voice notes (tone the AI writes in), and the FAQ document (used to
              auto-answer simple DMs in the Inbox).
            </HelpStep>
            <HelpStep n={5}>
              Expand <strong className="text-[#1A3A5C]">Autonomous posting</strong> to set the Autonomy mode
              (Manual/Semi-autonomous/Fully autonomous), Posts per day, evergreen Content topics fed to the
              generator, and hard-blocked Banned words.
            </HelpStep>
            <HelpStep n={6}>
              Use the toggle switch to turn a brand&apos;s autonomy on/off, or{" "}
              <strong className="text-[#1A3A5C]">Pause all autonomy</strong> to immediately halt every brand at
              once. Click <strong className="text-[#1A3A5C]">Save</strong> after editing any settings.
            </HelpStep>
            <HelpNote>
              A red banner on a brand means autonomy paused itself and needs your input — read the reason, fix it,
              then click <strong>Resume</strong>. Some brands (without their own TikTok) post through Revalor
              LLC&apos;s shared TikTok connection instead — that&apos;s expected, not a bug.
            </HelpNote>
          </HelpButton>
        </div>
        <div className="flex gap-2">
          {brands.some((b) => b.autonomy_enabled) && (
            <button
              onClick={pauseAllAutonomy}
              disabled={togglingAutonomy === "all"}
              className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition-colors disabled:opacity-50"
              title="Immediately turn off autonomous posting for every brand"
            >
              {togglingAutonomy === "all" ? "Pausing…" : "Pause all autonomy"}
            </button>
          )}
          <button
            onClick={() => setShowAddForm((v) => !v)}
            className="px-4 py-2 rounded-lg bg-[#1A3A5C] text-white text-sm font-medium hover:bg-[#15304a] transition-colors"
          >
            + Add Brand
          </button>
        </div>
      </div>

      {showAddForm && (
        <div className="mb-4 p-4 bg-white border-2 border-[#B8860B] rounded-xl flex gap-3">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. VisionWorkx"
            className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm"
          />
          <button onClick={addBrand} className="px-4 py-2 rounded-lg bg-[#1A3A5C] text-white text-sm font-medium">
            Create
          </button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {sortBrands(brands).map((brand) => {
          const fields = fieldsFor(brand);
          const covers = COVERS_BY_BRAND[brand.name];
          const sharedTiktokAccountId = brands.find((b) => b.name === SHARED_TIKTOK_BRAND_NAME)?.socialapi_tiktok_account_id ?? null;
          const ownTiktok = !!brand.socialapi_tiktok_account_id;
          const viaSharedTiktok = !ownTiktok && brand.name !== SHARED_TIKTOK_BRAND_NAME && !!sharedTiktokAccountId;
          const tiktokConnected = ownTiktok || viaSharedTiktok;
          return (
            <div key={brand.id}>
              <div className="flex items-center gap-2 mb-2 px-1">
                {BRAND_LOGOS[brand.name] && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={BRAND_LOGOS[brand.name]} alt={`${brand.name} logo`} className="w-8 h-8 rounded-lg object-contain" />
                )}
                <h3 className="font-semibold text-[#1A3A5C]">{brand.name}</h3>
              </div>
              <div className="bg-white border-2 border-[#B8860B] rounded-xl p-5">
              <div className="grid grid-cols-2 gap-2 mb-4">
                <PlatformRow
                  icon={<FacebookIcon active={!!brand.fb_page_id} />}
                  label="Facebook"
                  connected={!!brand.fb_page_id}
                  account={brand.fb_page_id ? {
                    username: null,
                    profilePictureUrl: fbPages[brand.id]?.pictureUrl ?? null,
                    label: `${fbPages[brand.id]?.name ?? "Page"} · ${brand.fb_page_id}`,
                    warning: fbPages[brand.id]?.mismatch ? "Access is for a different Page — reconnect" : undefined,
                  } : undefined}
                  connectHref={`/api/social/connect/facebook/connect?brandId=${brand.id}`}
                  connectColor="#1877F2"
                  onDisconnect={() => disconnectPlatform(brand, "facebook", "Facebook")}
                  extra={
                    brand.fb_page_id && (
                      <>
                        <a
                          href={`/api/social/connect/facebook/connect?brandId=${brand.id}`}
                          className="text-[10px] text-slate-400 hover:text-slate-600 hover:underline"
                          title="Re-run Facebook connect — use this after linking an Instagram account to this Page, to pull it in"
                        >
                          Reconnect
                        </a>
                        {brand.socialapi_facebook_account_id ? (
                          <span className="text-[10px] text-green-700" title="DMs/comments for this Page are connected via SocialAPI">
                            · DMs on
                          </span>
                        ) : (
                          <a
                            href={`/api/admin/social/socialapi/connect?brand_id=${brand.id}&platform=facebook-inbox`}
                            className="text-[10px] text-slate-400 hover:text-slate-600 hover:underline"
                            title="Connect this Page's DMs/comments — separate from posting, powered by SocialAPI"
                          >
                            · Connect DMs
                          </a>
                        )}
                      </>
                    )
                  }
                />
                <PlatformRow
                  icon={<InstagramIcon active={!!brand.socialapi_account_id} uid={brand.id} />}
                  label="Instagram"
                  connected={!!brand.socialapi_account_id}
                  account={brand.socialapi_account_id ? connectedAccounts[brand.socialapi_account_id] : undefined}
                  connectHref={`/api/admin/social/socialapi/connect?brand_id=${brand.id}`}
                  connectColor="#BC3081"
                  onDisconnect={() => disconnectPlatform(brand, "instagram", "Instagram")}
                />
                <PlatformRow
                  icon={<TikTokIcon active={tiktokConnected} />}
                  label="TikTok"
                  connected={tiktokConnected}
                  account={brand.socialapi_tiktok_account_id ? connectedAccounts[brand.socialapi_tiktok_account_id] : undefined}
                  connectHref={`/api/admin/social/socialapi/connect?brand_id=${brand.id}&platform=tiktok`}
                  connectColor="#EAFBFF" // TikTok white: the admin is dark (command-theme.css)
                  onDisconnect={ownTiktok ? () => disconnectPlatform(brand, "tiktok", "TikTok") : undefined}
                  extra={
                    viaSharedTiktok && (
                      <span
                        className="text-[10px] text-slate-400"
                        title={`Posts through ${SHARED_TIKTOK_BRAND_NAME}'s shared TikTok connection`}
                      >
                        · via {SHARED_TIKTOK_BRAND_NAME}
                      </span>
                    )
                  }
                />
                <PlatformRow
                  icon={<YouTubeIcon active={!!brand.socialapi_youtube_account_id} />}
                  label="YouTube"
                  connected={!!brand.socialapi_youtube_account_id}
                  account={brand.socialapi_youtube_account_id ? connectedAccounts[brand.socialapi_youtube_account_id] : undefined}
                  connectHref={`/api/admin/social/socialapi/connect?brand_id=${brand.id}&platform=youtube`}
                  connectColor="#FF0000"
                  onDisconnect={() => disconnectPlatform(brand, "youtube", "YouTube")}
                />
              </div>
              <button
                onClick={() => setExpandedSettings((prev) => ({ ...prev, [brand.id]: !isSettingsExpanded(brand) }))}
                className="w-full flex items-center justify-between text-xs font-medium text-slate-500 hover:text-[#1A3A5C] mb-1"
              >
                <span>Settings &amp; voice</span>
                <span>{isSettingsExpanded(brand) ? "▾" : "▸"}</span>
              </button>

              {isSettingsExpanded(brand) && (
                <>
              {covers && (
                <div className="flex items-center gap-3 flex-wrap mb-4 mt-2 p-2 bg-slate-50 border border-[#B8860B] rounded-lg">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Covers</span>
                  {covers.map((p) => (
                    <div key={p.name} className="flex items-center gap-1.5" title={p.name}>
                      {p.logo && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.logo} alt={`${p.name} logo`} className="w-5 h-5 rounded object-contain" />
                      )}
                      <span className="text-xs text-slate-600">{p.name}</span>
                    </div>
                  ))}
                </div>
              )}
              <label className="block text-xs font-medium text-slate-500 mb-1 mt-2">Website link (added to Facebook posts)</label>
              <input
                value={fields.websiteUrl}
                onChange={(e) => updateField(brand.id, "websiteUrl", e.target.value)}
                placeholder="https://chorebit.vercel.app"
                className="w-full border border-green-600 rounded-lg px-3 py-2 text-sm mb-3"
              />
              <label className="block text-xs font-medium text-slate-500 mb-1">Brand voice notes</label>
              <textarea
                value={fields.voiceNotes}
                onChange={(e) => updateField(brand.id, "voiceNotes", e.target.value)}
                rows={2}
                className="w-full border border-green-600 rounded-lg px-3 py-2 text-sm mb-3 resize-none"
                placeholder="Confident, founder-built, no corporate jargon..."
              />
              <label className="block text-xs font-medium text-slate-500 mb-1">FAQ document (used for DM auto-reply)</label>
              <textarea
                value={fields.faqDocument}
                onChange={(e) => updateField(brand.id, "faqDocument", e.target.value)}
                rows={4}
                className="w-full border border-green-600 rounded-lg px-3 py-2 text-sm mb-3 resize-none"
                placeholder="Q: How much does it cost? A: ..."
              />
                </>
              )}

              <div className="border-t border-slate-200 pt-3 mt-1 mb-3">
                <div className="flex items-center justify-between mb-2">
                  <button
                    onClick={() => setExpandedAutonomy((prev) => ({ ...prev, [brand.id]: !isAutonomyExpanded(brand) }))}
                    className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-400 hover:text-[#1A3A5C]"
                  >
                    <span>{isAutonomyExpanded(brand) ? "▾" : "▸"}</span>
                    <span>Autonomous posting</span>
                  </button>
                  <button
                    onClick={() => toggleAutonomy(brand)}
                    disabled={togglingAutonomy === brand.id}
                    className={`relative w-10 h-5 rounded-full transition-colors disabled:opacity-50 ${brand.autonomy_enabled ? "bg-green-600" : "bg-slate-300"}`}
                    title={brand.autonomy_enabled ? "On — click to turn off" : "Off — click to turn on"}
                  >
                    <span
                      className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-transform ${brand.autonomy_enabled ? "translate-x-5" : "translate-x-0.5"}`}
                    />
                  </button>
                </div>

                {brand.autonomy_paused_at && (
                  <div className="mb-3 p-2.5 rounded-lg bg-red-50 border border-red-200">
                    <p className="text-xs font-medium text-red-700 mb-1">Paused — needs your input</p>
                    <p className="text-xs text-red-600 mb-2">{brand.autonomy_paused_reason}</p>
                    <button
                      onClick={() => resumeAutonomy(brand)}
                      disabled={togglingAutonomy === brand.id}
                      className="text-xs font-medium text-red-700 hover:underline disabled:opacity-50"
                    >
                      Resume
                    </button>
                  </div>
                )}

                {isAutonomyExpanded(brand) && (
                  <>
                <label className="block text-xs font-medium text-slate-500 mb-1">Autonomy mode</label>
                <select
                  value={fields.autonomyMode}
                  onChange={(e) => updateField(brand.id, "autonomyMode", e.target.value)}
                  className="w-full border border-green-600 rounded-lg px-3 py-2 text-sm mb-3"
                >
                  <option value="manual">Manual — every autonomous post needs review</option>
                  <option value="semi_autonomous">Semi-autonomous — only low-risk posts auto-publish</option>
                  <option value="fully_autonomous">Fully autonomous — auto-publish unless high-risk</option>
                </select>

                <label className="block text-xs font-medium text-slate-500 mb-1">Posts per day</label>
                <input
                  type="number"
                  min={1}
                  value={fields.postingFrequencyPerDay}
                  onChange={(e) => updateField(brand.id, "postingFrequencyPerDay", e.target.value)}
                  className="w-full border border-green-600 rounded-lg px-3 py-2 text-sm mb-3"
                />

                <label className="block text-xs font-medium text-slate-500 mb-1">Content topics (comma-separated, evergreen)</label>
                <textarea
                  value={fields.contentTopics}
                  onChange={(e) => updateField(brand.id, "contentTopics", e.target.value)}
                  rows={2}
                  className="w-full border border-green-600 rounded-lg px-3 py-2 text-sm mb-3 resize-none"
                  placeholder="product updates, customer wins, behind the scenes"
                />

                <label className="block text-xs font-medium text-slate-500 mb-1">Banned words (comma-separated — always blocks a post)</label>
                <textarea
                  value={fields.bannedWords}
                  onChange={(e) => updateField(brand.id, "bannedWords", e.target.value)}
                  rows={2}
                  className="w-full border border-green-600 rounded-lg px-3 py-2 text-sm mb-3 resize-none"
                  placeholder="guarantee, cure, free trial"
                />
                  </>
                )}
              </div>

              <button
                onClick={() => saveBrand(brand)}
                disabled={saving === brand.id}
                className="text-sm font-medium text-[#1A3A5C] hover:underline disabled:opacity-50"
              >
                {saving === brand.id ? "Saving…" : "Save"}
              </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// One row per platform inside a brand card — replaces the old wrapped
// row of icon+badge+avatar+link per platform, which got unreadable once
// a 4th and 5th platform (YouTube, and previously TikTok) were added.
function PlatformRow({
  icon,
  label,
  connected,
  account,
  connectHref,
  connectColor,
  onDisconnect,
  extra,
}: {
  icon: React.ReactNode;
  label: string;
  connected: boolean;
  account?: { username: string | null; profilePictureUrl: string | null; label?: string; warning?: string };
  connectHref: string;
  connectColor: string;
  onDisconnect?: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 py-2 px-2 bg-slate-50 border border-[#B8860B] rounded-lg">
      <div className="flex items-center gap-1.5">
        {icon}
        <span className="text-xs font-medium text-slate-600">{label}</span>
      </div>
      {connected ? (
        <div className="flex items-center gap-1.5 flex-wrap">
          {account ? (
            <span className="flex items-center gap-1.5" title={`Real connected ${label} account — verify this matches the brand`}>
              {account.profilePictureUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={account.profilePictureUrl}
                  alt={`Connected ${label} account`}
                  className="w-4 h-4 rounded-full object-cover border border-slate-200"
                />
              )}
              <span className="text-[11px] text-slate-500">{account.label ?? (account.username ? `@${account.username}` : "Connected")}</span>
              {account.warning && <span className="text-[10px] font-semibold text-red-600">{account.warning}</span>}
            </span>
          ) : (
            <span className="text-[11px] font-medium text-green-700">Connected</span>
          )}
          {onDisconnect && (
            <button onClick={onDisconnect} className="text-[10px] text-slate-400 hover:text-red-600 hover:underline">
              Disconnect
            </button>
          )}
          {extra}
        </div>
      ) : (
        <a href={connectHref} className="text-[11px] font-medium hover:underline" style={{ color: connectColor }}>
          Connect
        </a>
      )}
    </div>
  );
}

function ConnectPicker({
  sessionId,
  brands,
  setBrands,
}: {
  sessionId: string;
  brands: SocialBrand[];
  setBrands: React.Dispatch<React.SetStateAction<SocialBrand[]>>;
}) {
  const [pages, setPages] = useState<{ pageId: string; pageName: string }[] | null>(null);
  const [brandId, setBrandId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState<string | null>(null);
  // Say which brand this connection is for — the picker used to say only "this brand",
  // which made a VisionWorkx connect look like it was for another brand.
  const brandName = brands.find((b) => b.id === brandId)?.name ?? "this brand";

  useEffect(() => {
    fetch(`/api/social/connect/facebook/session/${sessionId}`)
      .then((r) => r.json())
      .then((body) => {
        if (body.error) setError(body.error);
        else {
          setPages(body.pages);
          setBrandId(body.brandId);
        }
      });
  }, [sessionId]);

  async function choosePage(pageId: string) {
    const res = await fetch("/api/social/connect/facebook/finalize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, pageId }),
    });
    const body = await res.json();
    if (res.ok) {
      setDone(pages?.find((p) => p.pageId === pageId)?.pageName ?? "the Page");
      setBrands((prev) => prev.map((b) => (b.id === brandId ? { ...b, fb_page_id: pageId } : b)));
    } else {
      setError(body.error ?? "Failed to connect");
    }
  }

  if (done) {
    return <div className="mb-4 p-3 rounded-xl bg-green-100 border border-green-300 text-green-700 text-sm"><strong>{brandName}</strong> is now connected to the Facebook Page <strong>{done}</strong> — refresh to see the update.</div>;
  }

  return (
    <div className="mb-4 p-4 bg-white border-2 border-[#B8860B] rounded-xl">
      <p className="text-sm font-medium text-[#1A3A5C] mb-3">Connecting <strong>{brandName}</strong> to Facebook — pick its Page:</p>
      {error && <p className="text-sm text-red-600 mb-2">{error}</p>}
      {pages === null && !error && <p className="text-sm text-slate-500">Loading…</p>}
      <div className="flex flex-wrap gap-2">
        {pages?.map((p) => (
          <button
            key={p.pageId}
            onClick={() => choosePage(p.pageId)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm text-[#1A3A5C] hover:border-[#1A3A5C] transition-colors"
          >
            {p.pageName}
            {/* Page IDs tell look-alike Pages apart (e.g. "Revalor Wellness" vs "Revalor-Wellness"). */}
            <span className="ml-1.5 text-xs text-slate-400">{p.pageId}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
