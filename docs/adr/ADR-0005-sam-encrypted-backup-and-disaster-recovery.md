# ADR-0005: Encrypted Monthly Full + Daily Differential Backups & Disaster Recovery (SAM Phase 2)

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2026-12-03 |
| Deciders | Dev Ejay |
| Answers | SAM Phase 2 Backups & Disaster Recovery |
| Supersedes | — (Extends `ADR-0004` for off-provider 3-2-1 backup & recovery) |
| Affects | `ops.md`, `security.md`, `data-model.md`, `api.md`, `build.md`, `test-plan.md`, `flow.md`, `sprint.md`, `vercel.json`, `.github/workflows/scheduled-backup.yml`, `src/lib/backup/`, `supabase/migrations/0005_backup_storage_bucket.sql` |

## Context

Following Phase 1 OWASP Top 10:2021 hardening (`ADR-0004`), Talaan had zero automated database or Storage backups (`docs/ops.md` §5: `Last restore test: Never`). Standard Postgres dumps do not capture Supabase Storage blobs (`notebook-pages/*.enc`), and storing snapshots solely inside Supabase fails the **3-2-1 backup rule** if the project is unavailable.

Checking the schema (`0001_initial_schema.sql`) also established that `stores`, `customers`, `pages`, and `entries` only have `created_at` (no `updated_at`), and `confirm_page` updates rows in place and deletes removed unconfirmed entries.

## Decision Drivers

- **Monthly Full + Daily Differential:** Full baseline on day 1 of each month (or auto-fallback if no monthly baseline exists), followed by daily differentials on days 2–31 (`24h` RPO).
- **Zero missed DB mutations (`ponytail`):** Daily differentials snapshot all 6 tiny Postgres tables in JSON while storing **only newly uploaded `notebook-pages/*.enc` Storage blobs** since the monthly Full baseline (`base_backup_id`, `base_backup_at`). This avoids adding `updated_at` / soft-delete triggers while keeping daily archives lightweight and restore chains limited to 2 files (`Monthly Full` + `Latest Differential`).
- **Cryptographic Key Separation (OWASP A02):** Archives use AES-256-GCM (`TLBK` envelope) with a dedicated `BACKUP_ENCRYPTION_KEY` (separate from `DATA_ENCRYPTION_KEY`, plus `BACKUP_ENCRYPTION_KEY_PREVIOUS` rotation), gzip compression, SHA-256 body digest, and deterministic integer-centavo checksum verification (`src/lib/ledger/math.ts`).
- **Chain-Aware Retention:** Keep the latest 2 monthly chains (~60 days) and never delete a Full baseline while retained Differentials depend on it.

## Options Considered

| Option | Pros | Cons / Why Rejected |
|---|---|---|
| **Hybrid Monthly Full + Daily Differential (Full DB JSON + Differential Storage `.enc`)** | Zero missed row edits/deletes, tiny daily size, max 2-file restore chain, zero new dependencies | Re-exports DB JSON rows daily (acceptable: store ledger tables are kilobytes) — **Chosen** |
| Row-level DB `updated_at` differential triggers | Textbook DB row diff | Requires `updated_at` triggers + soft-delete tombstones across 4 tables; higher restore complexity (`Rejected`) |
| Third-party paid backup SaaS / Supabase Pro PITR | Managed point-in-time recovery | Requires paid tier / external vendor; does not bundle off-provider Storage `.enc` blobs (`Rejected`) |

## Decision

Implement `src/lib/backup/` (`schemas.ts`, `bundle.ts`, `service.ts`), `supabase/migrations/0005_backup_storage_bucket.sql` (`system-backups` bucket exclusive to `service_role`), `GET /api/cron/backup` (`vercel.json` `0 18 * * *`), `.github/workflows/scheduled-backup.yml` (off-provider 60-day GitHub Artifacts + automated `verify-backup.ts` drill), and Admin CLI scripts (`npm run backup`, `backup:verify`, `backup:restore` defaulting to `--dry-run`).

## Consequences

- **Positive:** 3-2-1 encrypted backups across Supabase `system-backups`, GitHub Actions Artifacts, and local admin CLI; deterministic pre- and post-restore centavo integrity checks; zero new npm dependencies.
- **Operational obligation:** Operators must push `0005_backup_storage_bucket.sql`, provision `BACKUP_ENCRYPTION_KEY` in `.env`, Vercel, and GitHub Actions Secrets, and keep an offline copy of both `BACKUP_ENCRYPTION_KEY` and `DATA_ENCRYPTION_KEY` for disaster recovery (`RB-06`).
