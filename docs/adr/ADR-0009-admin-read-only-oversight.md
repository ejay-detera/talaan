# ADR-0009: Read-Only System Administration Oversight & Step-Up Backup Download

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2026-12-08 |
| Deciders | Dev Ejay |
| Answers | SAM System Administration Oversight |
| Supersedes | — |
| Affects | `docs/security.md`, `docs/api.md`, `docs/data-model.md`, `docs/flow.md`, `docs/ops.md` |

## Context

Talaan already maintains append-only `public.audit_logs` (`0004_security_hardening.sql`), AES-256-GCM encrypted `.talaan.enc` system backups in private Supabase Storage `system-backups` (`0005_backup_storage_bucket.sql`), and tenant-isolated store ledgers (`stores`, `customers`, `pages`, `entries`). System administration requires a dedicated `/admin` interface to inspect audit logs, verify backup recency and download raw `.talaan.enc` archives, and inspect all store ledgers without modifying any user's financial data or exposing encrypted contact PII.

## Decision drivers

- Preserve strict cross-tenant RLS isolation on normal merchant routes while enabling read-only administrative oversight.
- Prevent privilege escalation via client-editable metadata (`user_metadata`) or unconfirmed email addresses.
- Protect raw `.talaan.enc` backup archive downloads with step-up authentication and brute-force rate limiting.
- Minimize customer PII exposure under RA 10173 by omitting raw/decrypted contact fields in admin ledger views.

## Options considered

| Option | Pros | Cons | Evidence |
|---|---|---|---|
| A. Server-side `app_metadata.role === 'admin'` OR confirmed `ADMIN_EMAILS` env + `service_role` read-only services + step-up password verification | Zero schema changes to auth tables, fail-closed server authorization, keeps `FORCE RLS` intact for store owners | Requires server env `ADMIN_EMAILS` / provisioning (`seed:admin`) | `src/lib/security/admin-auth.ts`, `docs/security.md` §5 |
| B. Separate `admin_users` DB table queried via RLS | DB-stored list | Extra migration + circular RLS complexity when querying cross-tenant stores | — |
| C. Decrypt backup in browser or expose phone numbers blurred via CSS | Convenient display | Leaks sensitive PII into DOM/network and weakens AES-256-GCM at-rest guarantee | `docs/security.md` §2 |

## Decision

We will implement Option A: admin authorization is enforced server-side via `isAdminUser()` (`user.app_metadata?.role === 'admin'` or email-confirmed match in server-only `ADMIN_EMAILS`), cross-store reads run exclusively through `src/services/admin/*` using `createAdminClient()` after `requireAdminUser()` passes, admin store views omit `phone_optional` and `email_optional` completely at the API layer (returning only `has_phone`/`has_email` booleans), and `.talaan.enc` downloads execute via `POST` with step-up password verification, rate limiting (`5 / 10 min`), and append-only audit logging.

## Consequences

- **Positive:** Store ledgers remain strictly read-only in `/admin`; non-admins receive `403 FORBIDDEN` or redirect to `/dashboard` with `admin_access_denied` logged.
- **Negative / accepted trade-off:** Operators must provision `ADMIN_EMAILS` (and `SUPABASE_SERVICE_ROLE_KEY`) in `.env` / Vercel server env before `/admin` loads live cross-store data.
- **Follow-up work:** Branches `feat/admin-audit-logs`, `feat/admin-backups`, `feat/admin-user-ledgers`, and `feat/seed-50-records`.

## Assumptions

- Admin operators verify downloaded `.talaan.enc` archives offline using `npm run backup:verify` / `npm run backup:restore` with custody of `BACKUP_ENCRYPTION_KEY`.

## Rejected options — do not re-propose without new evidence

- Using `user_metadata.role` for admin checks — rejected because `user_metadata` is modifiable by authenticated users via Supabase Auth client updates.
- CSS-blurring raw phone/email strings in admin DOM — rejected because network JSON and DOM still leak PII; omitting fields server-side enforces real minimization.
