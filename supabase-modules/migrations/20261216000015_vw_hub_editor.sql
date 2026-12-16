-- Revalor Hub Phase 3: client editor (draft → preview → publish) and photo storage.
-- APPLY TO: visionworkx-modules (project vgyvycepumnrtseciofx), NOT the main project.
-- Safe to re-run. Rollback (needs the owner's OK; the bucket must be emptied first):
--   drop function if exists public.vw_hub_publish(uuid, jsonb);
--   drop table if exists public.vw_hub_drafts;
--   drop table if exists public.vw_hub_upload_links;
--   delete from storage.buckets where id = 'vw-hub-media';
--
-- Access (plain English):
--   * vw_hub_drafts — one unpublished draft per business. RLS is ON with NO policies, so
--     no browser can read or write it. Owners reach their own draft only through
--     VisionWorkx server routes that first check they own the workspace.
--   * vw-hub-media bucket — photos for Hub profiles and microsites. Anyone can VIEW a photo
--     (they appear on public pages), but there are NO storage policies, so no browser can
--     list, upload or delete. The server hands an owner a one-time upload link for a path
--     inside their own folder (<workspace id>/...). jpg/png/webp only, 5 MB max.
--   * vw_hub_upload_links — one row per photo upload link handed out, so the server can
--     cap uploads per business per day. RLS ON, NO policies: server only.
--   * vw_hub_publish() — copies a checked draft into the live listing, its sections and
--     categories in one step (all or nothing). Only the server (service role) may run it.

create table if not exists public.vw_hub_drafts (
  workspace_id uuid primary key references public.vw_hub_listings(workspace_id) on delete cascade,
  data         jsonb not null,
  updated_by   uuid,
  updated_at   timestamptz not null default now()
);
alter table public.vw_hub_drafts enable row level security;
revoke all on public.vw_hub_drafts from anon, authenticated;

create table if not exists public.vw_hub_upload_links (
  id           bigint generated always as identity primary key,
  workspace_id uuid not null references public.vw_hub_listings(workspace_id) on delete cascade,
  created_at   timestamptz not null default now()
);
create index if not exists vw_hub_upload_links_ws_idx on public.vw_hub_upload_links (workspace_id, created_at);
alter table public.vw_hub_upload_links enable row level security;
revoke all on public.vw_hub_upload_links from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vw-hub-media', 'vw-hub-media', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- p_data is the draft AFTER the server has validated it (lib/hub/editor.ts):
--   { profile: {business_name, tagline, about, phone, email, website_url, street, city, region,
--               postal_code, show_address, service_area[], socials{}, veteran_owned, logo_url, hero_url},
--     hours: {...}, template_key, theme: {preset}, categories: [slug, ...] (first = primary),
--     sections: [{type, visible, content}, ...] }  -- order = position
create or replace function public.vw_hub_publish(p_workspace uuid, p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  pr jsonb := p_data->'profile';
begin
  update public.vw_hub_listings set
    business_name = pr->>'business_name',
    tagline       = nullif(pr->>'tagline', ''),
    about         = nullif(pr->>'about', ''),
    phone         = nullif(pr->>'phone', ''),
    email         = nullif(pr->>'email', ''),
    website_url   = nullif(pr->>'website_url', ''),
    street        = nullif(pr->>'street', ''),
    city          = nullif(pr->>'city', ''),
    region        = nullif(pr->>'region', ''),
    postal_code   = nullif(pr->>'postal_code', ''),
    show_address  = coalesce((pr->>'show_address')::boolean, true),
    service_area  = coalesce(array(select jsonb_array_elements_text(pr->'service_area')), '{}'),
    socials       = coalesce(pr->'socials', '{}'::jsonb),
    veteran_owned = coalesce((pr->>'veteran_owned')::boolean, false),
    logo_url      = nullif(pr->>'logo_url', ''),
    hero_url      = nullif(pr->>'hero_url', ''),
    hours         = coalesce(p_data->'hours', '{}'::jsonb),
    template_key  = coalesce(p_data->>'template_key', template_key),
    theme         = coalesce(p_data->'theme', theme)
  where workspace_id = p_workspace;
  if not found then raise exception 'no Hub listing for workspace %', p_workspace; end if;

  delete from public.vw_hub_sections where workspace_id = p_workspace;
  insert into public.vw_hub_sections (workspace_id, type, position, content, visible)
  select p_workspace, s.value->>'type', (s.ordinality * 10)::int,
         coalesce(s.value->'content', '{}'::jsonb), coalesce((s.value->>'visible')::boolean, true)
    from jsonb_array_elements(coalesce(p_data->'sections', '[]'::jsonb)) with ordinality s;

  delete from public.vw_hub_listing_categories where workspace_id = p_workspace;
  insert into public.vw_hub_listing_categories (workspace_id, category_id, is_primary)
  select p_workspace, c.id, k.ordinality = 1
    from jsonb_array_elements_text(coalesce(p_data->'categories', '[]'::jsonb)) with ordinality k
    join public.vw_hub_categories c on c.slug = k.value and c.active;

  delete from public.vw_hub_drafts where workspace_id = p_workspace;
end $$;
revoke all on function public.vw_hub_publish(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.vw_hub_publish(uuid, jsonb) to service_role;
