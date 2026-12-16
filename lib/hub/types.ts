// Revalor Hub: row shapes for the vw_hub_* tables in the visionworkx-modules project
// (supabase-modules/migrations/20261216000013_vw_hub_directory.sql).

export type HubTier = "listing" | "microsite" | "pro";
export type HubStatus = "draft" | "active" | "paused";
export type HubSectionType = "services" | "gallery" | "testimonials" | "faq" | "cta";
export type HubDay = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

/** {"mon": [["08:00","17:00"]], "sat": []} — a missing or empty day means closed. */
export type HubHours = Partial<Record<HubDay, [string, string][]>>;

export interface HubListing {
  workspace_id: string;
  slug: string;
  business_name: string;
  tier: HubTier;
  status: HubStatus;
  template_key: string;
  /** Microsite address label (<subdomain>.sites.revalorllc.com); Microsite/Pro only. */
  subdomain: string | null;
  /** {"preset": "<theme key>"} — see lib/hub/templates.ts. */
  theme: Record<string, unknown>;
  tagline: string | null;
  about: string | null;
  phone: string | null;
  email: string | null;
  website_url: string | null;
  street: string | null;
  city: string | null;
  region: string | null;
  postal_code: string | null;
  show_address: boolean;
  service_area: string[];
  hours: HubHours;
  socials: Record<string, string>;
  logo_url: string | null;
  hero_url: string | null;
  veteran_owned: boolean;
  is_sample: boolean;
  updated_at: string;
}

export interface HubCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  position: number;
}

export interface HubSection {
  id: string;
  type: HubSectionType;
  position: number;
  content: Record<string, unknown>;
}

/** A listing with the categories it belongs to, as shown on cards and profiles. */
export interface HubListingWithCategories extends HubListing {
  categories: HubCategory[];
}
