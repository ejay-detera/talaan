-- Migration 0009: Admin Audit Log Query Indexes (SAM System Administration)
-- Compliant with supabase-postgres-best-practices (query-missing-indexes)
-- Supports global newest-first and action-filtered admin audit queries without sequential scans.

create index if not exists idx_audit_logs_occurred_at
  on public.audit_logs(occurred_at desc);

create index if not exists idx_audit_logs_action_occurred
  on public.audit_logs(action, occurred_at desc);
