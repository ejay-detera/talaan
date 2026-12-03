-- Migration 0005: Private System Backups Storage Bucket (SAM Phase 2)
-- Compliant with supabase-postgres-best-practices (security-privileges)
-- Exclusively accessible via service_role (zero anon/authenticated RLS policies)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'system-backups',
  'system-backups',
  false,
  52428800, -- 50 MB max per encrypted backup archive
  array['application/octet-stream']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = array['application/octet-stream'];
