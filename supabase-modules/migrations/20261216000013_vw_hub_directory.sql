-- Revalor Hub Phase 1: public directory of client businesses.
-- APPLY TO: visionworkx-modules (project vgyvycepumnrtseciofx), NOT the main project.
-- Reuses vw_workspaces as the "tenant": one workspace per client business, so a Hub
-- client is the same login, Stripe customer and lead inbox as a Modules client.
-- Hub data is a 1:1 extension (vw_hub_listings.workspace_id). vw_workspaces itself is
-- NOT changed and is never readable by the public (it holds webhook_secret).
--
-- Run ONCE, in a fresh SQL-editor tab. Rollback (new tables only, nothing depends on
-- them; needs the owner's OK because it deletes Hub data):
--   drop table if exists public.vw_hub_placements, public.vw_hub_listing_categories,
--     public.vw_hub_sections, public.vw_hub_categories, public.vw_hub_listings;
--   drop function if exists public.vw_hub_join_text(text[]);
--
-- Access (plain English):
--   * Anyone (signed out included) can read ACTIVE listings, their VISIBLE sections,
--     their categories and their CURRENT placements. Nothing else.
--   * A workspace's own members can also read their listing while it's draft/paused.
--   * Nobody but the VisionWorkx server (service role) can create or change anything.
--     Owner editing arrives in Phase 3 with column-level grants (tier, status,
--     subdomain, custom_domain stay server-only even then).
--   * Revalor admin goes through the server-side admin API (Phase 3b), not RLS.

-- array_to_string is only STABLE, which a stored generated column won't accept.
-- For text[] it is in fact deterministic, so this wrapper is declared IMMUTABLE.
create or replace function public.vw_hub_join_text(arr text[]) returns text
language sql immutable parallel safe set search_path = '' as $$
  select coalesce(pg_catalog.array_to_string(arr, ' '), '')
$$;

-- ── listing: one per workspace ──────────────────────────────────────────────
create table public.vw_hub_listings (
  workspace_id   uuid primary key references public.vw_workspaces(id) on delete cascade,
  slug           text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'),
  business_name  text not null check (char_length(business_name) between 1 and 120),
  tier           text not null default 'listing' check (tier in ('listing','microsite','pro')),
  status         text not null default 'draft'   check (status in ('draft','active','paused')),
  subdomain      text unique check (subdomain is null or subdomain ~ '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$'),
  custom_domain  text unique check (custom_domain is null or char_length(custom_domain) <= 253),
  template_key   text not null default 'trades' check (template_key in ('trades','professional','food_retail')),
  theme          jsonb not null default '{}'::jsonb,          -- preset key + colours only
  tagline        text check (tagline is null or char_length(tagline) <= 160),
  about          text check (about is null or char_length(about) <= 4000),
  phone          text check (phone is null or char_length(phone) <= 40),
  email          text check (email is null or char_length(email) <= 254),
  website_url    text check (website_url is null or website_url ~ '^https?://'),
  street         text check (street is null or char_length(street) <= 200),
  city           text check (city is null or char_length(city) <= 100),
  region         text check (region is null or char_length(region) <= 50),   -- state, e.g. DE
  postal_code    text check (postal_code is null or char_length(postal_code) <= 20),
  show_address   boolean not null default true,               -- service-area businesses can hide it
  service_area   text[] not null default '{}',
  hours          jsonb not null default '{}'::jsonb,          -- {"mon":[["08:00","17:00"]],...}
  socials        jsonb not null default '{}'::jsonb,          -- {"facebook":"https://..."}
  logo_url       text check (logo_url is null or logo_url ~ '^https://'),
  hero_url       text check (hero_url is null or hero_url ~ '^https://'),
  veteran_owned  boolean not null default false,
  is_sample      boolean not null default false,              -- seeded demo rows, badged "Sample"
  -- The public reads these instead of street / postal_code (see grants below), so a
  -- home-based business that hides its address never exposes it through the API.
  public_street      text generated always as (case when show_address then street end) stored,
  public_postal_code text generated always as (case when show_address then postal_code end) stored,
  search         tsvector generated always as (
                   setweight(to_tsvector('english', coalesce(business_name,'')), 'A') ||
                   setweight(to_tsvector('english', coalesce(tagline,'')), 'B') ||
                   setweight(to_tsvector('english', coalesce(city,'') || ' ' || public.vw_hub_join_text(service_area)), 'B') ||
                   setweight(to_tsvector('english', coalesce(about,'')), 'C')
                 ) stored,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index vw_hub_listings_active_idx on public.vw_hub_listings (status) where status = 'active';
create index vw_hub_listings_search_idx on public.vw_hub_listings using gin (search);
create trigger vw_hub_listings_touch before update on public.vw_hub_listings
  for each row execute function public.vw_touch_updated_at();

-- ── template sections ───────────────────────────────────────────────────────
create table public.vw_hub_sections (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.vw_hub_listings(workspace_id) on delete cascade,
  type         text not null check (type in ('services','gallery','testimonials','faq','cta')),
  position     integer not null default 0,
  content      jsonb not null default '{}'::jsonb,
  visible      boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index vw_hub_sections_ws_idx on public.vw_hub_sections (workspace_id, position);
create trigger vw_hub_sections_touch before update on public.vw_hub_sections
  for each row execute function public.vw_touch_updated_at();

-- ── categories ──────────────────────────────────────────────────────────────
create table public.vw_hub_categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$'),
  name        text not null check (char_length(name) between 1 and 80),
  description text check (description is null or char_length(description) <= 300),
  position    integer not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.vw_hub_listing_categories (
  workspace_id uuid not null references public.vw_hub_listings(workspace_id) on delete cascade,
  category_id  uuid not null references public.vw_hub_categories(id) on delete cascade,
  is_primary   boolean not null default false,
  primary key (workspace_id, category_id)
);
create index vw_hub_listing_categories_cat_idx on public.vw_hub_listing_categories (category_id);

-- ── paid placements (featured / category top / spotlight) ──────────────────
create table public.vw_hub_placements (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.vw_hub_listings(workspace_id) on delete cascade,
  type         text not null check (type in ('featured','category_top','spotlight')),
  category_id  uuid references public.vw_hub_categories(id) on delete cascade,
  starts_at    timestamptz not null default now(),
  ends_at      timestamptz not null,
  created_at   timestamptz not null default now(),
  check (ends_at > starts_at),
  check (type <> 'category_top' or category_id is not null)
);
create index vw_hub_placements_live_idx on public.vw_hub_placements (type, starts_at, ends_at);

-- ── Row Level Security ──────────────────────────────────────────────────────
alter table public.vw_hub_listings           enable row level security;
alter table public.vw_hub_sections           enable row level security;
alter table public.vw_hub_categories         enable row level security;
alter table public.vw_hub_listing_categories enable row level security;
alter table public.vw_hub_placements         enable row level security;

revoke all on public.vw_hub_listings, public.vw_hub_sections, public.vw_hub_categories,
              public.vw_hub_listing_categories, public.vw_hub_placements from anon, authenticated;
grant select on public.vw_hub_sections, public.vw_hub_categories,
                public.vw_hub_listing_categories, public.vw_hub_placements to anon, authenticated;
-- Listings: column-level read. NOT granted: street and postal_code (the public gets
-- public_street / public_postal_code, which are empty when the address is hidden),
-- and subdomain, custom_domain, theme (server-only until the phases that need them).
grant select (workspace_id, slug, business_name, tier, status, template_key, tagline, about, phone, email,
              website_url, public_street, city, region, public_postal_code, show_address, service_area, hours,
              socials, logo_url, hero_url, veteran_owned, is_sample, search, created_at, updated_at)
  on public.vw_hub_listings to anon, authenticated;

-- Anyone may read a listing that is active.
create policy "public reads active listings" on public.vw_hub_listings
  for select to anon, authenticated using (status = 'active');
-- A workspace's members may read their own listing in any status (draft preview).
create policy "members read own listing" on public.vw_hub_listings
  for select to authenticated using (public.vw_is_member(workspace_id));

-- Anyone may read a visible section of an active listing.
create policy "public reads visible sections" on public.vw_hub_sections
  for select to anon, authenticated using (
    visible and exists (select 1 from public.vw_hub_listings l
                        where l.workspace_id = vw_hub_sections.workspace_id and l.status = 'active'));
-- Members may read all of their own sections, hidden ones included.
create policy "members read own sections" on public.vw_hub_sections
  for select to authenticated using (public.vw_is_member(workspace_id));

-- Anyone may read active categories.
create policy "public reads active categories" on public.vw_hub_categories
  for select to anon, authenticated using (active);

-- Anyone may see which categories an active listing is in.
create policy "public reads active listing categories" on public.vw_hub_listing_categories
  for select to anon, authenticated using (
    exists (select 1 from public.vw_hub_listings l
            where l.workspace_id = vw_hub_listing_categories.workspace_id and l.status = 'active'));
create policy "members read own listing categories" on public.vw_hub_listing_categories
  for select to authenticated using (public.vw_is_member(workspace_id));

-- Anyone may see placements that are running now, for active listings.
create policy "public reads live placements" on public.vw_hub_placements
  for select to anon, authenticated using (
    now() >= starts_at and now() < ends_at
    and exists (select 1 from public.vw_hub_listings l
                where l.workspace_id = vw_hub_placements.workspace_id and l.status = 'active'));
create policy "members read own placements" on public.vw_hub_placements
  for select to authenticated using (public.vw_is_member(workspace_id));

-- No insert/update/delete policies: only the server (service role) writes in Phase 1.

-- ── starter categories (data, editable later from the admin API) ───────────
insert into public.vw_hub_categories (slug, name, position) values
  ('plumbing','Plumbing',10), ('electrical','Electrical',20), ('hvac','Heating & Cooling',30),
  ('landscaping','Landscaping',40), ('cleaning','Cleaning',50), ('contractors','Contractors & Remodeling',60),
  ('auto','Auto Services',70), ('professional-services','Professional Services',80),
  ('food-drink','Food & Drink',90), ('retail','Retail',100)
on conflict (slug) do nothing;

-- Sample listings (5–10, is_sample = true, workspaces billing_status 'comped') are
-- inserted by a separate seed script, not this migration, so removing them later is
-- one clearly-scoped step that needs your OK.
