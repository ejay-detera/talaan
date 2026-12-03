# ADR-0004: OWASP Top 10:2021 Security Hardening Baseline & AES-256-GCM Encryption at Rest (SAM Deployed System)

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2026-12-03 |
| Deciders | Dev Ejay |
| Answers | [`security.md`](../security.md) §10 Open Decisions #1, #2 |
| Supersedes | — (Extends `ADR-0001` & `ADR-0003` for deployed Vercel + Supabase SAM operations) |
| Affects | `foundation.md`, `security.md`, `data-model.md`, `api.md`, `ops.md`, `test-plan.md`, `flow.md`, `build.md`, `evidence.md`, `sprint.md`, `next.config.ts`, `src/proxy.ts`, `src/lib/security/`, `supabase/migrations/0004_security_hardening.sql` |

## Context

Talaan was initially built for the Meta Global AI Developer Hackathon (Oct 26 – Nov 4, 2026) with several production controls intentionally deferred (e.g., server-side rate limiting deferred in `security.md` §10 #2, unsigned 1-hour signed image URLs, plaintext DB PII columns, and no Next.js security headers or `proxy.ts`).

Transitioning Talaan into a **Vercel-deployed system for System Administration Management (SAM)** requires closing verified vulnerabilities across every **OWASP Top 10:2021 (`A01`–`A10`)** category, including live-verified database gaps discovered on `2026-12-03`:
- `next@16.4.3` had 7 active advisories (`npm audit --omit=dev`), including Cache Components poisoning (`GHSA-vvgp-ww4w-46vf`) while `cacheComponents: true` was enabled.
- Live Supabase introspection confirmed `anon` retained `SELECT` grants on core tables and `EXECUTE` permission on `public.confirm_page` (`P0001: PAGE_NOT_FOUND`), while duplicate `0002_` migration naming prevented `0002_counter_payments_and_credit_limit.sql` from being applied.
- Confirmed ledger records were mutable/deletable via PostgREST `FOR ALL` RLS policies, and `confirm_page` trusted caller-supplied totals.
- Customer phone numbers (`customers.phone_optional`), reminder drafts (`reminders.message`), and handwritten notebook photos (`notebook-pages`) lacked application-layer encryption at rest.

## Decision Drivers

- **OWASP Top 10:2021 alignment:** Every control traces directly to `A01`–`A10`.
- **Vercel Serverless Compatibility:** Rate limiting, session refresh, and encryption must work across stateless Vercel serverless isolates without per-instance memory desync.
- **Code Economy (`ponytail`):** Reuse platform primitives (`node:crypto`, Next.js 16 `proxy.ts` + `headers()`, Postgres RPC/RLS/triggers) with zero new paid third-party services.
- **Backward Compatibility:** AES-256-GCM decryption must transparently read legacy unencrypted rows/images while encrypting all new and updated writes.

## Options Considered

| Area | Option Chosen | Rejected Alternatives & Why |
|---|---|---|
| **Data at Rest (A02)** | Node `node:crypto` **AES-256-GCM** envelope encryption (`src/lib/security/crypto.ts`) with random 96-bit IV, 128-bit GCM auth tag, tenant/record AAD binding, and `DATA_ENCRYPTION_KEY_PREVIOUS` rotation for `customers.phone_optional`, `reminders.message`, and `notebook-pages` blobs served via authenticated `GET /api/pages/[id]/image`. | **Disk encryption only:** Rejected because Supabase disk encryption does not protect against DB dumps, SQL leaks, or unauthenticated signed-URL leakage. **External KMS (AWS KMS/Vault):** Rejected as unnecessary operational complexity for SAM Vercel deployment. |
| **Rate Limiting (A04)** | **Supabase Postgres RPC (`public.check_rate_limit`)** over `public.rate_limits` invoked via `service_role` (with local dev/test in-memory fallback and fail-closed production posture). | **In-memory `Map` in production:** Rejected because Vercel serverless instances do not share memory. **Upstash Redis:** Rejected to avoid introducing a new external paid dependency when Supabase Postgres is already deployed. |
| **Image Delivery (A01/A02)** | Authenticated, RLS-checked, rate-limited **`GET /api/pages/[id]/image`** streaming decrypted AES-256-GCM blobs with `Cache-Control: private, no-store`. | **Shortened 300s Supabase Signed URLs:** Rejected because bearer signed URLs still allow unauthenticated access if leaked and cannot decrypt application-layer AES-256-GCM storage blobs. |
| **Network Perimeter (A01/A05/A07)** | Next.js 16 **`src/proxy.ts`** (Supabase SSR cookie refresh, same-origin CSRF check on mutating `/api/*`, protected route redirect) + static CSP & security headers in `next.config.ts` (`poweredByHeader: false`). | **Nonce-based CSP:** Rejected because Next.js 16 local docs (`content-security-policy.md`) note nonces disable static/partial prerendering and conflict with `cacheComponents: true`. |
| **Database Immutability & Audit (A01/A08/A09)** | Forward-only `0004_security_hardening.sql`: `REVOKE ALL FROM PUBLIC, anon`, `TO authenticated` + `FORCE ROW LEVEL SECURITY`, confirmed-row immutability triggers, authoritative SQL total recomputation in `confirm_page`, Storage bucket size/MIME allowlist, and append-only `public.audit_logs`. | **Application-only enforcement:** Rejected because authenticated users hold `NEXT_PUBLIC_SUPABASE_ANON_KEY` and can invoke PostgREST directly. |

## Decision

Adopt the complete **OWASP Top 10:2021 Security Hardening Baseline** across application code (`src/proxy.ts`, `next.config.ts`, `src/lib/security/*`, API routes, Auth UX, `SignOutButton`) and Supabase Postgres (`0003_counter_payments_and_credit_limit.sql`, `0004_security_hardening.sql`).

Required deployment environment variables on Vercel:
- `DATA_ENCRYPTION_KEY` (32-byte hex or base64 AES-256-GCM key; optional `DATA_ENCRYPTION_KEY_PREVIOUS` during rotation)
- `SUPABASE_SERVICE_ROLE_KEY` (server-only; required for rate limiting, audit logging, and cron cleanup)
- `CRON_SECRET` (32+ random bytes; verified via constant-time SHA-256 + `crypto.timingSafeEqual`)
- `ENABLE_DEMO_AUTH=false` (kill-switch disabling anonymous demo auth by default in production)

## Consequences

- **Positive:** Closes all 15 verified security gaps mapped to OWASP `A01`–`A10`; zero npm production or dev vulnerabilities; true AES-256-GCM confidentiality and integrity (GCM tag + AAD) for customer PII and notebook photos; append-only SAM audit trail.
- **Negative / operational obligations:** Operators must provision `DATA_ENCRYPTION_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `CRON_SECRET` in Vercel and push migrations `0003_` and `0004_` to Supabase before deploying. Losing `DATA_ENCRYPTION_KEY` without backup makes encrypted PII/images unrecoverable (covered in upcoming Phase 2 Backups & DR).
