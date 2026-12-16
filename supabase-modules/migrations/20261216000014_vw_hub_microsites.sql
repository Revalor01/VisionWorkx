-- Revalor Hub Phase 2: client microsites at <subdomain>.sites.revalorllc.com.
-- APPLY TO: visionworkx-modules (project vgyvycepumnrtseciofx), NOT the main project.
-- Run ONCE, in a fresh SQL-editor tab. Rollback (needs the owner's OK):
--   revoke select (subdomain, custom_domain, theme) on public.vw_hub_listings from anon, authenticated;
--   alter table public.vw_hub_listings drop constraint if exists vw_hub_listings_subdomain_format,
--     drop constraint if exists vw_hub_listings_custom_domain_format;
--
-- Access (plain English):
--   * The public may now read a listing's site address (subdomain, custom_domain) and
--     its preset theme. These are public by nature once a microsite is live, and RLS
--     still limits the public to ACTIVE listings only. Street / postal code stay hidden.
--   * Nothing else changes: only the server writes.

-- Site addresses are stored lowercase, and a few names are reserved so a client can
-- never take an address that looks like ours.
alter table public.vw_hub_listings
  add constraint vw_hub_listings_subdomain_format check (
    subdomain is null or (
      subdomain = lower(subdomain)
      and subdomain not in ('www','api','app','admin','mail','email','ftp','hub','directory','sites',
                            'revalor','support','help','status','login','secure','billing','static','cdn')
    )
  ),
  add constraint vw_hub_listings_custom_domain_format check (
    custom_domain is null or (
      custom_domain = lower(custom_domain)
      and custom_domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'
      and custom_domain not like '%revalorllc.com'
      and custom_domain not like '%.vercel.app'
    )
  );

grant select (subdomain, custom_domain, theme) on public.vw_hub_listings to anon, authenticated;
