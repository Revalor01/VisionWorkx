-- APPLIED to the main VisionWorkx project (etiddiiqmcipmqsktjvf) on 2026-12-28; kept here as the record.
-- Removes file rules that let ANY signed-in account read, upload or delete.
-- No files, tables or data are touched.
begin;

-- case-documents
drop policy if exists "Authenticated upload to case-documents" on storage.objects;
drop policy if exists "Authenticated users can read case documents" on storage.objects;
drop policy if exists "Authenticated users can upload to own folder" on storage.objects;
drop policy if exists "Clients can upload to own case folders" on storage.objects;
drop policy if exists "Users can read files in their folders" on storage.objects;
drop policy if exists "storage: admin all" on storage.objects;
drop policy if exists "storage: client read own" on storage.objects;
drop policy if exists "storage: client upload own case" on storage.objects;
drop policy if exists "storage_insert" on storage.objects;
drop policy if exists "storage_select" on storage.objects;
drop policy if exists "storage_upload" on storage.objects;

-- documents
drop policy if exists "Admins can delete documents" on storage.objects;
drop policy if exists "Admins can manage all documents" on storage.objects;
drop policy if exists "Authenticated users can read documents" on storage.objects;
drop policy if exists "Authenticated users can upload documents" on storage.objects;

-- product-images
drop policy if exists "authenticated users can upload product images" on storage.objects;

commit;
