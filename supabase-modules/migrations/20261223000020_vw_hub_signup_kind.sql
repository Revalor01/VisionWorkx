-- Revalor Hub: paid upgrades of an EXISTING listing (owner "Upgrade" button, admin "Send upgrade
-- payment link"). APPLY TO: visionworkx-modules (project vgyvycepumnrtseciofx). Apply BEFORE merging.
-- Safe to re-run. Rollback (needs the owner's OK):
--   alter table public.vw_hub_signups drop column if exists kind;
--
-- kind = 'new'     a new customer from Get listed: paying creates their workspace and listing (as today).
-- kind = 'upgrade' an existing listing's owner: paying raises THAT listing's tier, and when the paid
--                  plan ends the listing drops back to the free tier instead of being hidden.
-- Existing rows are all 'new'. Access is unchanged (RLS on, no policies: server only).

alter table public.vw_hub_signups
  add column if not exists kind text not null default 'new';

do $$ begin
  alter table public.vw_hub_signups add constraint vw_hub_signups_kind_check check (kind in ('new','upgrade'));
exception when duplicate_object then null; end $$;

-- At most one open upgrade per listing, so two clicks can't make two payment links.
create unique index if not exists vw_hub_signups_open_upgrade_idx
  on public.vw_hub_signups (workspace_id) where kind = 'upgrade' and status in ('enquiry','approved');
