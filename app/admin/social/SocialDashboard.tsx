"use client";

import { useState } from "react";
import type { SocialBrand, SocialContent, SocialVideoAsset, SocialInboxItem, LinkedInPost } from "@/lib/database.types";
import BrandsTab from "./BrandsTab";
import ContentTab from "./ContentTab";
import VideoTab from "./VideoTab";
import StudioTab from "./StudioTab";
import InboxTab from "./InboxTab";
import RecapTab from "./RecapTab";
import PerformanceTab from "./PerformanceTab";
import HelpTab from "./HelpTab";
import PlanTab, { type PlannerInfo } from "./PlanTab";
import LinkedInTab from "./LinkedInTab";
import CalendarTab, { type BlogPostCalendarRow, type CampaignCalendarRow, type VideoJobCalendarRow } from "./CalendarTab";
import { FacebookIcon, InstagramIcon, TikTokIcon, YouTubeIcon, LinkedInIcon } from "./PlatformIcons";

type Tab = "performance" | "plan" | "brands" | "content" | "video" | "studio" | "linkedin" | "inbox" | "calendar" | "recap" | "help";

const ADMIN_TABS: Tab[] = ["performance", "plan", "brands", "content", "video", "studio", "linkedin", "inbox", "calendar", "recap", "help"];
const PUBLIC_TABS: Tab[] = ["video", "studio"];

export default function SocialDashboard({
  isAdmin,
  initialBrands,
  initialContent,
  initialVideoAssets,
  initialInboxItems,
  initialBlogPosts,
  initialCampaigns,
  initialVideoJobs,
  initialLinkedInPosts,
  initialTab,
  renaissanceCovered = [],
  planner = null,
  plannerError,
}: {
  isAdmin: boolean;
  initialBrands: SocialBrand[];
  initialContent: SocialContent[];
  initialVideoAssets: SocialVideoAsset[];
  initialInboxItems: SocialInboxItem[];
  initialBlogPosts: BlogPostCalendarRow[];
  initialCampaigns: CampaignCalendarRow[];
  initialVideoJobs: VideoJobCalendarRow[];
  initialLinkedInPosts: LinkedInPost[];
  // Optional starting tab from ?tab= (e.g. a deep link to the LinkedIn tab).
  initialTab?: string;
  // Products a live Renaissance (revalor-admin Autopilot) campaign is promoting right now.
  renaissanceCovered?: string[];
  // The monthly planner's inputs (Revalor LLC brand, connected platforms, approved videos, saved plans).
  planner?: PlannerInfo | null;
  plannerError?: string;
}) {
  const [tab, setTab] = useState<Tab>(() => {
    const allowed = isAdmin ? ADMIN_TABS : PUBLIC_TABS;
    return initialTab && (allowed as string[]).includes(initialTab) ? (initialTab as Tab) : isAdmin ? "performance" : "video";
  });
  const [brands, setBrands] = useState(initialBrands);
  const [content, setContent] = useState(initialContent);
  const [videoAssets, setVideoAssets] = useState(initialVideoAssets);
  const [inboxItems, setInboxItems] = useState(initialInboxItems);
  const [linkedInPosts, setLinkedInPosts] = useState(initialLinkedInPosts);

  const openInboxCount = inboxItems.filter((i) => i.status === "open" && i.classification === "requires_human").length;
  const pausedBrandCount = brands.filter((b) => b.autonomy_paused_at).length;

  const TABS: Tab[] = isAdmin ? ADMIN_TABS : PUBLIC_TABS;

  return (
    <div className="min-h-screen bg-blue-50">

      <div className="max-w-admin mx-auto px-4 sm:px-6 lg:px-10 py-8">
        <div className="mb-6">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-[#1A3A5C]">Revalor Video and Social Media Manager</h1>
            <div className="flex items-center gap-1.5">
              <FacebookIcon />
              <InstagramIcon uid="header" />
              <TikTokIcon />
              <YouTubeIcon />
              <LinkedInIcon />
            </div>
          </div>
          <p className="text-slate-500 text-sm mt-1">Internal Revalor use only</p>
        </div>

        {renaissanceCovered.length > 0 && (
          <div className="mb-6 rounded-xl border-2 border-[#B8860B] bg-white px-4 py-3 text-sm text-slate-700">
            <span className="font-semibold text-[#1A3A5C]">Renaissance campaign running:</span> {renaissanceCovered.join(", ")}. Social&apos;s own daily autopilot skips {renaissanceCovered.length === 1 ? "this product" : "these products"} while {renaissanceCovered.length === 1 ? "it runs" : "they run"} — the campaign&apos;s posts still appear here and on the Calendar.{" "}
            <a href="https://revalor-admin.vercel.app/renaissance/campaigns" className="text-[#1A3A5C] underline">Open campaigns</a>
          </div>
        )}

        <div className="flex gap-1 mb-6 bg-white border-2 border-[#B8860B] rounded-xl p-1 w-full sm:w-fit overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3 sm:px-5 py-2 rounded-lg text-sm font-medium capitalize transition-colors shrink-0 relative ${
                tab === t ? "bg-[#1A3A5C] text-white" : "text-slate-500 hover:bg-slate-100"
              }`}
            >
              {t}
              {t === "inbox" && openInboxCount > 0 && (
                <span className="ml-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold bg-red-500 text-white rounded-full">
                  {openInboxCount}
                </span>
              )}
              {t === "brands" && pausedBrandCount > 0 && (
                <span
                  className="ml-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold bg-red-500 text-white rounded-full"
                  title="Brands paused, waiting on your input"
                >
                  {pausedBrandCount}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Kept mounted (just hidden) so going to the Video tab to approve a video and back doesn't reset the plan's settings. */}
        {isAdmin && (
          <div className={tab === "plan" ? "" : "hidden"}>
            <PlanTab planner={planner} plannerError={plannerError} />
          </div>
        )}
        {tab === "brands" && <BrandsTab brands={brands} setBrands={setBrands} />}
        {tab === "content" && (
          <ContentTab
            isAdmin={isAdmin}
            brands={brands}
            content={content}
            setContent={setContent}
            videoAssets={videoAssets}
            setVideoAssets={setVideoAssets}
          />
        )}
        {tab === "video" && <VideoTab brands={brands} videoAssets={videoAssets} setVideoAssets={setVideoAssets} />}
        {tab === "studio" && <StudioTab brands={brands} videoAssets={videoAssets} setVideoAssets={setVideoAssets} />}
        {tab === "linkedin" && (
          <LinkedInTab
            brands={brands}
            posts={linkedInPosts}
            setPosts={setLinkedInPosts}
            videoAssets={videoAssets}
            setVideoAssets={setVideoAssets}
          />
        )}
        {tab === "inbox" && <InboxTab brands={brands} inboxItems={inboxItems} setInboxItems={setInboxItems} />}
        {tab === "calendar" && (
          <CalendarTab
            brands={brands}
            content={content}
            blogPosts={initialBlogPosts}
            campaigns={initialCampaigns}
            videoJobs={initialVideoJobs}
            linkedinPosts={linkedInPosts}
            campaignPostNames={Object.fromEntries((planner?.campaignPosts ?? []).map((p) => [p.id, p.campaignName]))}
            onReschedule={
              isAdmin
                ? async (id, scheduledAt) => {
                    const res = await fetch(`/api/social/content/${id}/reschedule`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scheduledAt }) });
                    const body = await res.json().catch(() => ({}));
                    if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
                    setContent((prev) => prev.map((c) => (c.id === id ? { ...c, scheduled_at: body.scheduledAt } : c)));
                  }
                : undefined
            }
          />
        )}
        {tab === "performance" && <PerformanceTab brands={brands} />}
        {tab === "recap" && <RecapTab />}
        {tab === "help" && <HelpTab />}
      </div>
    </div>
  );
}
