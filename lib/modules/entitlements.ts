// What a workspace sees in its menu: what it pays for is open, the rest shows as
// locked options (an upgrade prompt), and the demo workspace can mask options to
// preview what a given customer would see. Display-only: nothing here changes data.
import { billingAllowsService, PLANS, type ModulePlan } from "./plans";

export const FEATURES = ["submissions", "bookings", "modules", "emails", "hub"] as const;
export type Feature = (typeof FEATURES)[number];
/** included = normal link, locked = greyed with an upgrade page, hidden = not shown. */
export type Access = "included" | "locked" | "hidden";
export type AccessMap = Record<Feature, Access>;

export interface AccessInput {
  billingStatus: string | null | undefined;
  /** The workspace has a Revalor Hub listing. */
  inHub: boolean;
  isOwner: boolean;
  hasBookingModule: boolean;
  hasAnyModule: boolean;
}

export type Product = "modules" | "hub";
export const FEATURE_INFO: Record<Feature, { label: string; product: Product; blurb: string }> = {
  submissions: { label: "Submissions", product: "modules", blurb: "Every enquiry, quote request and booking your forms collect, in one inbox you can sort, mark and export." },
  bookings: { label: "Bookings", product: "modules", blurb: "A booking calendar for your website: customers pick a time, you get the appointment and a reminder goes out." },
  modules: { label: "Modules & install", product: "modules", blurb: "Build forms, quote calculators and booking pages and put them on your website with one snippet." },
  emails: { label: "Emails", product: "modules", blurb: "Automatic confirmations, alerts and follow-ups for every submission, with a log of everything sent." },
  hub: { label: "Hub listing", product: "hub", blurb: "Your business listed on Revalor Hub, with a page you can edit and, on higher plans, your own site." },
};
export const PRODUCT_INFO: Record<Product, { name: string; price: string }> = {
  modules: { name: "VisionWorkx Modules", price: "from $49/month, with a 14-day trial" },
  hub: { name: "Revalor Hub", price: "from $29/month" },
};

/**
 * A Hub-only customer pays for the Hub and nothing else: they are in the Hub, their
 * Modules billing isn't running and they have built no modules. Everyone else keeps
 * the full Modules menu exactly as before (a trial not yet started, a lapsed card
 * and so on are handled by billing, not by hiding pages).
 */
export function isHubOnly(i: AccessInput): boolean {
  return i.inHub && !billingAllowsService(i.billingStatus) && !i.hasAnyModule;
}

export function computeAccess(i: AccessInput): AccessMap {
  const modules: Access = isHubOnly(i) ? "locked" : "included";
  return {
    submissions: modules,
    modules,
    emails: modules,
    bookings: modules === "locked" ? "locked" : i.hasBookingModule ? "included" : "hidden",
    hub: i.inHub ? (i.isOwner ? "included" : "hidden") : "locked",
  };
}

// ---- Demo views (revalor-demo only) ----

export const DEMO_SLUGS: readonly string[] = ["revalor-demo"];
export const DEMO_VIEW_COOKIE = "vw-demo-view";
export const isDemoWorkspace = (slug: string) => DEMO_SLUGS.includes(slug);

export type DemoView =
  | { kind: "all" }
  | { kind: "plan"; plan: ModulePlan }
  | { kind: "hub" }
  | { kind: "custom"; masked: Feature[] };

export function parseDemoView(raw: string | null | undefined): DemoView {
  const v = (raw ?? "").trim();
  if ((PLANS as readonly string[]).includes(v)) return { kind: "plan", plan: v as ModulePlan };
  if (v === "hub") return { kind: "hub" };
  if (v.startsWith("custom:")) {
    const masked = v.slice(7).split(".").filter((f): f is Feature => (FEATURES as readonly string[]).includes(f));
    return { kind: "custom", masked: [...new Set(masked)] };
  }
  return { kind: "all" };
}

export function serializeDemoView(v: DemoView): string {
  if (v.kind === "plan") return v.plan;
  if (v.kind === "custom") return `custom:${v.masked.join(".")}`;
  return v.kind;
}

const ALL_OPEN: AccessMap = { submissions: "included", bookings: "included", modules: "included", emails: "included", hub: "included" };

/** The menu the demo shows for a chosen view, whatever the demo workspace really has. */
export function applyDemoView(view: DemoView): AccessMap {
  switch (view.kind) {
    case "all":
      return { ...ALL_OPEN };
    case "plan":
      return { ...ALL_OPEN, hub: "locked" };
    case "hub":
      return { submissions: "locked", bookings: "locked", modules: "locked", emails: "locked", hub: "included" };
    case "custom": {
      const out = { ...ALL_OPEN };
      for (const f of view.masked) out[f] = "hidden";
      return out;
    }
  }
}

export const DEMO_VIEW_LABELS: { key: string; label: string }[] = [
  { key: "all", label: "Everything" },
  { key: "starter", label: "Starter" },
  { key: "growth", label: "Growth" },
  { key: "pro", label: "Pro" },
  { key: "hub", label: "Hub only" },
];
