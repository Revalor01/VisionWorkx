import Link from "next/link";
import { redirect } from "next/navigation";
import { requireFeature } from "@/lib/modules/workspaceAccess";
import { loadEditorState } from "@/lib/hub/editorServer";
import { ABOUT_MIN } from "@/lib/hub/review";
import { MAX_CATEGORIES, MAX_ITEMS } from "@/lib/hub/editor";
import type { HubTier } from "@/lib/hub/types";

// Owner guide to the Hub tab: how drafts work, every field, sections, photos, look, going live and
// upgrades. Keep it in step with components/hub/HubEditor.tsx, lib/hub/editor.ts (limits) and
// lib/hub/tiers.ts (what each plan unlocks). Tags show which plan a field needs.

export const metadata = { title: "How your Hub listing works" };

type Need = "all" | "page" | "pro";
const NEED_LABEL: Record<Need, string> = { all: "All plans", page: "Hub Page and up", pro: "Hub Pro" };
const RANK: Record<HubTier, number> = { listing: 0, microsite: 1, pro: 2 };
const NEED_RANK: Record<Need, number> = { all: 0, page: 1, pro: 2 };

type Row = { field: string; need?: Need; what: string; tips?: string };

const PROFILE: Row[] = [
  { field: "Business name", what: "Your name as customers know it. Required. Up to 120 characters.", tips: "Use the name on your sign or truck, not your legal entity name (unless they're the same)." },
  { field: "Tagline", what: "One short line shown under your name. Up to 160 characters.", tips: "Say what you do and where, e.g. \"Family-owned plumbing in Kent County since 2004.\"" },
  { field: "About", what: `A description of your business. Up to 4,000 characters. At least ${ABOUT_MIN} characters are needed before you can submit for review.`, tips: "Cover what you do, who you serve, what makes you different, and how to get started." },
  { field: "Veteran-owned", what: "Shows a veteran-owned badge and lists you in the Hub's Veteran-Owned section. You can't switch this on yourself: Revalor verifies it.", tips: "Contact Revalor to add or change it." },
  { field: "Categories", what: `Tap to choose up to ${MAX_CATEGORIES}. The first one you pick (marked ★) is your main category. Tap again to remove one.`, tips: "At least one category is needed before you can submit. Customers browse by category, so pick the closest fit first." },
  { field: "Phone", what: "Powers the Call button on your listing. Must be a real phone number (at least 7 digits).", tips: "You need a phone number or an email (or both) before you can submit." },
  { field: "Email", what: "Where customers can email you. Must be a valid email address." },
  { field: "Other website (optional)", what: "A link to a website you already have. If you leave off https://, we add it.", tips: "Website taps are counted in Listing performance." },
  { field: "Street address", what: "Used for the Directions button and your location on the listing." },
  { field: "City / State / ZIP", what: "Your town, state and ZIP.", tips: "You need a town or at least one area you serve before you can submit." },
  { field: "Hide my street address", what: "Tick this to show only your town, never your street. For home-based businesses." },
  { field: "Areas you serve", what: "Towns or areas you cover, separated by commas. Up to 20 places, 60 characters each.", tips: "Example: Dover, Camden, Smyrna. Helps customers in nearby towns find you." },
  { field: "Social links", what: "Facebook, Instagram, LinkedIn, YouTube, TikTok, X, Google Business, Yelp and Nextdoor. Each must be a full address starting with https://.", tips: "Copy the address from your browser while you're on your page. Leave blank any you don't use." },
];

const HOURS: Row[] = [
  { field: "Day checkbox", what: "Tick a day to mark it open (it starts at 9:00 to 17:00). Untick it to show Closed." },
  { field: "Opens / closes", what: "Set the times for that day." },
  { field: "+ second time", what: "Adds a second time range for the same day, e.g. closed for lunch. The ✕ removes it." },
  { field: "Copy Monday to Tue–Fri", what: "Copies Monday's hours to Tuesday to Friday in one tap." },
];

const PHOTOS: Row[] = [
  { field: "Logo", what: "Your logo. Upload, Replace or Remove." },
  { field: "Main photo", what: "The large photo at the top of your page.", tips: "A wide (landscape) photo of your work, team or storefront works best." },
  { field: "Gallery", need: "page", what: `Up to ${MAX_ITEMS} photos. Add several at once, write a short description for each, reorder with ← →, or Remove.`, tips: "Descriptions help visitors who use screen readers." },
];

const SECTIONS: Row[] = [
  { field: "Services", what: "A list of what you offer: a name and a short description for each." },
  { field: "Questions & answers", what: "Common questions and your answers." },
  { field: "Customer reviews", need: "page", what: "What a customer said and their name, e.g. \"Sam, Dover\".", tips: "Use only real reviews from real customers, with their permission." },
  { field: "Photo gallery", need: "page", what: "Shows your gallery. Add and arrange the photos in the Photos tab." },
  { field: "Closing call to action", need: "page", what: "A short message and a button at the end of your page, e.g. \"Free estimates, call today.\" The button text defaults to Call now." },
];

const SECTION_CONTROLS: Row[] = [
  { field: "+ Add a section", what: "Adds a section at the bottom. Each section can hold up to 24 items." },
  { field: "Heading", what: "Optional. Replaces the section's default title." },
  { field: "+ Add / ✕", what: "Add an item to the section, or remove one." },
  { field: "↑ ↓", what: "Move the section up or down the page." },
  { field: "Hide / Show", what: "Hide a section without losing what you typed. Hidden sections are greyed out here and don't appear on your page." },
  { field: "Delete", what: "Removes the section and its content from your draft. If you change your mind before publishing, use Discard draft." },
];

const BUTTONS: Row[] = [
  { field: "Save draft", what: "Saves your changes privately. Visitors keep seeing your published version." },
  { field: "Preview", what: "Saves your changes and opens a private preview of exactly how your page will look. Only you can see it." },
  { field: "Publish", what: "Makes your changes public. If your listing is live, they show straight away. If it isn't live yet, they show once Revalor approves it." },
  { field: "Discard draft", what: "Throws away every unpublished change and goes back to what's live. It asks you to confirm first and can't be undone." },
];

function Tag({ need, tier }: { need: Need; tier: HubTier }) {
  const has = RANK[tier] >= NEED_RANK[need];
  return (
    <span className={`ml-2 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${has ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800"}`}>
      {NEED_LABEL[need]}{has ? "" : " · upgrade"}
    </span>
  );
}

function Table({ rows, tier, id }: { rows: Row[]; tier: HubTier; id: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" data-testid={`guide-${id}`}>
        <thead>
          <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500">
            <th className="w-1/4 py-2 pr-4 font-semibold">Field</th>
            <th className="py-2 pr-4 font-semibold">What it does</th>
            <th className="w-1/3 py-2 font-semibold">Tips</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.field} className="border-b border-gray-100 align-top last:border-0">
              <td className="py-2.5 pr-4 font-medium text-navy-dark">{r.field}{r.need && r.need !== "all" ? <Tag need={r.need} tier={tier} /> : null}</td>
              <td className="py-2.5 pr-4 text-gray-700">{r.what}</td>
              <td className="py-2.5 text-gray-500">{r.tips ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Section({ id, title, intro, children }: { id: string; title: string; intro?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="text-lg font-bold text-navy-dark">{title}</h2>
      {intro ? <p className="mt-1 text-sm text-gray-600">{intro}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

const TOC: [string, string][] = [
  ["drafts", "Drafts and publishing"], ["going-live", "Going live"], ["profile", "Profile tab"], ["hours", "Hours tab"],
  ["photos", "Photos tab"], ["sections", "Sections tab"], ["look", "Look tab"], ["performance", "Listing performance"],
  ["upgrades", "Upgrading your plan"], ["plan", "Your plan and cancelling"],
];

export default async function HubHelpPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const { workspace, role } = await requireFeature(slug, "hub");
  if (role !== "owner") redirect(`/workspace/${slug}`);
  const state = await loadEditorState(workspace.id);
  const tier: HubTier = state?.tier ?? "listing";
  const back = `/workspace/${workspace.slug}/hub`;

  return (
    <div className="space-y-6" data-testid="hub-guide">
      <div>
        <Link href={back} className="text-sm text-navy underline">← Back to your listing</Link>
        <h1 className="mt-2 text-2xl font-bold text-navy-dark">How your Hub listing works</h1>
        <p className="mt-1 max-w-3xl text-sm text-gray-600">
          A field-by-field guide to the Hub tab. Tags show which plan a field needs. Green means your plan includes it, amber means it comes with an upgrade.
        </p>
        <nav aria-label="Guide contents" className="mt-3 flex flex-wrap gap-2 text-sm">
          {TOC.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="rounded-full border border-gray-300 px-3 py-1 text-gray-700 hover:bg-gray-50">{label}</a>
          ))}
        </nav>
      </div>

      <Section id="drafts" title="Drafts and publishing" intro="Everything you change is a draft until you publish it. Customers only ever see your published version.">
        <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-gray-700">
          <li>Make your changes in any tab. The line under the title says <b>Unsaved changes</b>.</li>
          <li>Press <b>Save draft</b> to keep them. It now says <b>Draft saved — not published yet</b>. You can leave and come back later.</li>
          <li>Press <b>Preview</b> to see the page privately, exactly as it will look.</li>
          <li>Press <b>Publish</b> when you&apos;re happy. It goes back to <b>Showing what&apos;s live</b>.</li>
        </ol>
        <Table rows={BUTTONS} tier={tier} id="buttons" />
        <p className="mt-3 text-sm text-gray-600">If something is missing or wrong, a message above the tabs lists every field to fix. Nothing is saved until they&apos;re fixed.</p>
      </Section>

      <Section id="going-live" title="Going live" intro="New listings are private until Revalor checks them against our Terms.">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-700">
          <li>Fill in the Profile tab, then <b>Publish</b>.</li>
          <li>Press <b>Submit for review</b> on the card at the top. Before you can submit, your published listing needs: a business name, a category, a description of at least {ABOUT_MIN} characters, a phone number or email, and a town or area you serve. The card lists anything missing.</li>
          <li>We review it, usually within 2 business days, and email you.</li>
          <li>If we ask for <b>changes</b>, our note shows on the card. Update your listing, publish, and submit again.</li>
          <li>Once approved, your listing is live. After that, anything you publish shows straight away, with no new review.</li>
        </ol>
      </Section>

      <Section id="profile" title="Profile tab"><Table rows={PROFILE} tier={tier} id="profile" /></Section>
      <Section id="hours" title="Hours tab" intro="A day with no times shows as Closed."><Table rows={HOURS} tier={tier} id="hours" /></Section>
      <Section id="photos" title="Photos tab" intro="JPG, PNG or WebP, up to 5 MB each. New photos appear only after you publish."><Table rows={PHOTOS} tier={tier} id="photos" /></Section>
      <Section id="sections" title="Sections tab" intro="Sections are the blocks of content on your page, shown in the order you set.">
        <Table rows={SECTIONS} tier={tier} id="sections" />
        <h3 className="mb-1 mt-5 font-semibold text-navy-dark">Section controls</h3>
        <Table rows={SECTION_CONTROLS} tier={tier} id="section-controls" />
      </Section>
      <Section id="look" title="Look tab">
        <p className="text-sm text-gray-700">
          Pick a layout, then one of its colour themes (the two dots show its colours). Use <b>Preview</b> to see it with your content, then <b>Publish</b>.
          <Tag need="page" tier={tier} />
        </p>
        {RANK[tier] < 1 ? <p className="mt-2 text-sm text-gray-500">On the free plan the Look tab only previews paid looks on your page. Choosing and publishing one needs Hub Page or higher.</p> : null}
      </Section>
      <Section id="performance" title="Listing performance" intro="Shows once your listing is live.">
        <p className="text-sm text-gray-700">
          The last 30 days of profile views and taps on Call, Directions and Website. These count taps, not unique people. Bots aren&apos;t counted, and we don&apos;t identify visitors. Counting began in December 2026.
        </p>
      </Section>

      <Section id="upgrades" title="Upgrading your plan" intro="Upgrading keeps this listing and everything on it, and adds more features.">
        <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-gray-700">
          <li>On the <b>Upgrade your listing</b> card, choose Hub Page, Hub Plus or Hub Pro, and Monthly or Yearly. The card shows each plan&apos;s price and any setup fee.</li>
          <li>Press <b>Request upgrade</b>. Nothing is charged, and your listing doesn&apos;t change yet.</li>
          <li>We email you a secure payment link, usually within one business day. Revalor can also send you this link directly.</li>
          <li>On the payment page you see the exact total and the Terms. Tick to agree, then pay through Stripe.</li>
          <li>As soon as payment goes through, your listing moves to the new plan and you get a confirmation email. New tabs and sections appear the next time you open the Hub tab.</li>
        </ol>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="guide-plans">
            <thead>
              <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500">
                <th className="py-2 pr-4 font-semibold">Plan</th>
                <th className="py-2 font-semibold">What it adds in this editor</th>
              </tr>
            </thead>
            <tbody className="text-gray-700">
              <tr className="border-b border-gray-100 align-top"><td className="py-2.5 pr-4 font-medium text-navy-dark">Hub Listing (free)</td><td className="py-2.5">Profile, hours, logo and main photo, Services and Questions &amp; answers sections, Call and Directions buttons.</td></tr>
              <tr className="border-b border-gray-100 align-top"><td className="py-2.5 pr-4 font-medium text-navy-dark">Hub Page</td><td className="py-2.5">Your own one-page website, the Look tab, the photo gallery and every section type (reviews, gallery, closing call to action).</td></tr>
              <tr className="border-b border-gray-100 align-top"><td className="py-2.5 pr-4 font-medium text-navy-dark">Hub Plus</td><td className="py-2.5">Everything in Hub Page, plus a second page and booking and lead capture. Revalor sets these up with you.</td></tr>
              <tr className="align-top"><td className="py-2.5 pr-4 font-medium text-navy-dark">Hub Pro</td><td className="py-2.5">Everything in Hub Plus, plus more tools and connecting your own domain. Revalor sets these up with you.</td></tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-gray-600">Full plan details and prices are on the Pricing page. Only one upgrade request can be open at a time. To change a paid plan you already have, contact Revalor.</p>
      </Section>

      <Section id="plan" title="Your plan and cancelling">
        <p className="text-sm text-gray-700">
          With a paid plan, a <b>Your plan</b> card shows your plan, billing and status. Its <b>Cancel</b> button shows exactly what, if anything, you&apos;d be charged or refunded before you confirm, following the Terms you agreed to.
          If you cancel a plan you upgraded to, your listing stays up and goes back to the free Hub Listing. Anything that needs a paid plan, like your website, stops showing.
        </p>
      </Section>

      <p className="text-sm text-gray-500">Questions? Reply to any email from Revalor, or contact us at admin@revalorllc.com.</p>
    </div>
  );
}
