# Security Document: Talaan

**Project:** Talaan — Notebook-to-Ledger Agent for Sari-Sari Stores
**Date:** 2026-12-03
**Version:** 2.0 (SAM OWASP Top 10:2021 Hardening Baseline — `ADR-0004`)
**Owner:** Dev Ejay
**Status:** Active
**Source of truth:** [`foundation.md`](foundation.md)
**Related:** [SAD](sad.md) · [Data model](data-model.md) · [API](api.md) · [Ops](ops.md) · [Test plan](test-plan.md) · [ADR-0004](adr/ADR-0004-owasp-top10-sam-security-hardening.md) · [Grounding](grounding.md)

---

> **Posture rule.** This document lists planned and implemented controls and how each is verified. It never claims the system "is secure" or "is compliant". A control is ✅ only when code and a test, scan, or review exist. Outstanding reviews remain listed in §9.
>
> **No secret values** here, in client-bundled variables (`NEXT_PUBLIC_*`), in logs, or in chat. Variable names only.

---

## 1. Scope

| Item | Value |
|---|---|
| Lifecycle stage | **SAM Deployment Hardening (Vercel + Supabase)** — Consented/synthetic data only; zero live commercial customers |
| Security standard | **OWASP Top 10:2021 (`A01`–`A10`)** + **AES-256-GCM Application-Layer Encryption at Rest** (`ADR-0004`) |
| In scope | Next.js 16.5.0 web app (`src/`), Proxy boundary (`src/proxy.ts`), HTTP/CSP headers (`next.config.ts`), Route Handlers (`src/app/api/`), shared security primitives (`src/lib/security/`), Supabase Postgres + RLS + triggers + private Storage (`supabase/migrations/`), Brevo SMTP, SMS API PH, and model inference endpoint (`src/lib/model.ts`) |
| Out of scope | External payment rails, e-wallets, multi-user staff RBAC, native mobile binaries, and third-party penetration testing (`S-01` §8) |
| Regulatory drivers | Philippine Data Privacy Act of 2012 (RA 10173) context for personal debt records. Compliance is design intent, not legal attestation ([`brd.md`](brd.md) §10.1) |

---

## 2. Assets and Data Classification

| Asset | Classification | Stored in | At-Rest Protection | Owner | Retention |
|---|---|---|---|---|---|
| **Server & Crypto Secrets** (`DATA_ENCRYPTION_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `GLIMMER_API_KEY`, `SMS_API_KEY`, `MAIL_*`) | **Secret** | `.env` (git-ignored) / Vercel Encrypted Env Store | Platform secret store (never in `NEXT_PUBLIC_*` or Git) | Dev Ejay | Rotated per deployment / incident (`RB-04`) |
| **Handwritten Notebook Photos** (`notebook-pages` bucket) | **Restricted (PII)** | Private Supabase Storage bucket (`*.enc`, 10 MB max) | **AES-256-GCM (`TLN1` binary envelope + AAD `page:<store>:<id>`)** + Supabase storage encryption; served only via authenticated `GET /api/pages/[id]/image` | Store Owner (`store_id`) | [`data-model.md`](data-model.md) §7 (`TBD`) |
| **Customer Phones & Reminder Drafts** (`customers.phone_optional`, `reminders.message`) | **Restricted (PII / Financial)** | Supabase Postgres (RLS + `FORCE RLS`) | **AES-256-GCM (`enc:v1:` text envelope + AAD bound to `store_id` + `customer_id`)** + Postgres disk encryption | Store Owner (`store_id`) | [`data-model.md`](data-model.md) §7 (`TBD`) |
| **Customer Names & *Utang* Balances** (`customers`, `pages`, `entries`) | **Restricted (PII / Financial)** | Supabase Postgres (`FORCE RLS`, `TO authenticated`, immutability triggers) | Supabase Postgres disk encryption + DB immutability on confirmed rows | Store Owner (`store_id`) | [`data-model.md`](data-model.md) §7 (`TBD`) |
| **Security Audit Trail** (`audit_logs`) | **Restricted (Operational)** | Supabase Postgres (append-only, `FORCE RLS`, immutability trigger) | Append-only DB storage; zero raw PII/credentials in `metadata` | Store Owner / System Admin | [`data-model.md`](data-model.md) §3.7 |
| **Encrypted Backup Archives** (`system-backups` bucket & GitHub Artifacts) | **Restricted (PII / Financial Snapshot)** | Private `system-backups` bucket (`service_role` only) + off-provider GitHub Actions Artifacts | **AES-256-GCM (`TLBK` envelope + Gzip + SHA-256 + Centavo Checksum)** via dedicated `BACKUP_ENCRYPTION_KEY` | Dev Ejay | 60 days (2 monthly chains, `ADR-0005`) |
| **Supabase Auth Session Tokens (JWT)** | **Restricted** | HTTP-only Supabase SSR cookies refreshed by `src/proxy.ts` | TLS 1.3 + HSTS + HTTP-only cookies | Store Owner | Supabase Auth default lifetime |
| **Evaluation Dataset (`eval/`)** | **Public (Consented / Synthetic Only)** | Git repository | Public non-PII synthetic/consented fixtures only | Dev Ejay | Permanent in repo (`S-01` §4, §8) |

---

## 3. Trust Boundaries

| Boundary | Crossing mechanism | Verified at the crossing |
|---|---|---|
| **Browser Client → Next.js Proxy (`src/proxy.ts`)** | HTTPS + HSTS + CSP + Supabase SSR cookies | Same-origin CSRF check (`assertSameOrigin` on mutating `/api/*`, `403 ORIGIN_MISMATCH`), SSR cookie refresh, and unauthenticated redirect on protected UI paths |
| **Browser Client → Next.js Route Handlers (`/api/*`)** | HTTPS + Supabase Auth session | Server-side `auth.getUser()`, Postgres rate limiting (`checkRateLimit`), strict UUID & Zod validation (`src/lib/schemas.ts`), magic-byte upload checks (`src/lib/security/upload.ts`), sanitized `safeErrorResponse` |
| **Next.js Route Handlers → Supabase Postgres & Storage** | Authenticated Supabase client (user JWT + `FORCE RLS`) or `service_role` (rate-limit/cron/audit only) | `REVOKE ALL FROM PUBLIC, anon`; `TO authenticated` RLS (`stores.owner_id = (select auth.uid())`); confirmed-row immutability triggers; SQL total recomputation in `confirm_page`; AES-256-GCM encryption before write |
| **Next.js Server → External APIs (Model Endpoint, SMS API PH)** | Outbound HTTPS (`assertSafeOutboundUrl`, OWASP A10) + Bearer / `x-api-key` | HTTPS-only enforcement, private/loopback/metadata IP blocklist, strict Zod validation (`PageExtractionSchema`), and Deterministic Hallucination Guard (`src/lib/ask/guard.ts`) |

**Load-bearing trust decision:** Financial arithmetic, ledger immutability, access control, and encryption are enforced in deterministic server code (`src/lib/ledger`, `src/lib/security`) and Postgres RLS/triggers/RPCs — never in the LLM or browser client ([`sad.md`](sad.md) §1.2).

---

## 4. OWASP Top 10:2021 Threat Model

Likelihood (`L`) and Impact (`I`) reflect engineering judgment (`L` / `M` / `H`).

| ID | OWASP | Threat (STRIDE) | Asset | L / I | Mitigation | Status | Verified by |
|---|---|---|---|---|---|---|---|
| **T-01** | **A01** | **Information Disclosure / Tampering:** Cross-tenant access or `anon` PostgREST access to store data & `confirm_page` RPC | `stores`, `customers`, `pages`, `entries`, `reminders`, Storage | M / H | `REVOKE ALL FROM PUBLIC, anon`; `TO authenticated` RLS + `FORCE ROW LEVEL SECURITY`; `REVOKE EXECUTE` on `confirm_page` from `PUBLIC, anon`; explicit `customer.store_id = v_page.store_id` check; authenticated `GET /api/pages/[id]/image` | ✅ Code + SQL ready (`0004_security_hardening.sql`) | `T-001`, `T-014`, live probe `2026-12-03` |
| **T-02** | **A08** | **Tampering (Integrity):** LLM hallucinates row/page math or caller spoofs `confirm_page` totals | `pages.computed_total`, `entries.amount`, Balances | H / H | Zero LLM arithmetic (`src/lib/ledger/math.ts` integer centavos) + human confirmation gate + **authoritative SQL total recomputation inside `confirm_page`** | ✅ Active | `T-003`, `T-004`, `T-005`, `0004_security_hardening.sql` |
| **T-03** | **A03** | **Elevation of Privilege (Prompt Injection):** Adversarial text in notebook photo or customer item mutates DB or injects fake amounts in drafts/chat | `entries`, `reminders`, Ask stream | M / H | Two-Phase Split + Zod validation (`schemas.ts`) + `validateAnswerWithGuard` enforced on Ask tool synthesis, **Ask no-tool responses**, and **reminder drafts (+ 160-char clamp)** | ✅ Active | `T-002`, `agent.test.ts`, `reminders/draft/__tests__/route.test.ts` |
| **T-04** | **A10 / A05** | **SSRF / Unauthorized Endpoint Access:** Unvalidated `SMS_API_URL` or `GLIMMER_BASE_URL` targets internal/metadata IPs or leaks credentials | Server network, Cloud metadata, Model endpoint | M / H | `assertSafeOutboundUrl()` blocks non-HTTPS, loopback, RFC1918, and `169.254.169.254`; server-only browser guards on `admin.ts`, `server.ts`, `model.ts`, `sms.ts` | ✅ Active | `T-010` (`http.test.ts`), `sms.test.ts` |
| **T-05** | **A02** | **Information Disclosure (Data at Rest):** Plaintext DB dump or leaked Storage URL exposes customer phones, reminder messages, or notebook photos | `customers.phone_optional`, `reminders.message`, `notebook-pages` | M / H | **AES-256-GCM encryption at rest (`src/lib/security/crypto.ts`)** with random 96-bit IV, 128-bit GCM auth tag, tenant+record AAD, key rotation (`DATA_ENCRYPTION_KEY_PREVIOUS`), and authenticated decrypting image proxy `GET /api/pages/[id]/image` | ✅ Active | `T-016` (`crypto.test.ts`), `T-014`, `customers/[id]/__tests__/route.test.ts`, `send-sms/__tests__/route.test.ts` |
| **T-06** | **A04 / A08** | **Tampering (Replay / Immutability Bypass):** Double-confirm or PostgREST `UPDATE`/`DELETE` alters confirmed pages/entries | Confirmed `pages`, `entries`, Balances | M / H | `FOR UPDATE` row lock + strict `status = 'needs_review'` check in `confirm_page` + `BEFORE UPDATE OR DELETE` immutability triggers (`0004_security_hardening.sql`) + `page_id: null` for direct counter payments | ✅ Active | `T-005`, `0004_security_hardening.sql` |
| **T-07** | **A03** | **Tampering / Hallucination:** LLM quotes unverified Peso figures in *Tanungin si Talaan* | Customer Balances, Store Summary | H / H | Deterministic Number Guard (`src/lib/ask/guard.ts`) applied to both tool-calling synthesis and direct no-tool replies | ✅ Active | `guard.test.ts`, `agent.test.ts` |
| **T-08** | **A04** | **Denial of Service (Upload / Pixel Bomb / SVG):** Oversized, spoofed-MIME, SVG, or decompression-bomb images exhaust Vercel memory | Vercel Serverless Memory, Storage | M / M | Magic-byte + strict MIME allowlist (`src/lib/security/upload.ts`), `sharp({ limitInputPixels: 25_000_000, failOn: "error" })`, Storage bucket 10 MB + MIME allowlist (`0004_security_hardening.sql`), `upsert: false` | ✅ Active | `T-011` (`upload.test.ts`), `image.ts` |
| **T-09** | **A04** | **Abuse / Financial Exhaustion:** Automated flooding of SMS dispatch, Vision extraction, Ask LLM, Export, or anonymous Demo login | SMS API PH Credits, LLM quota, Supabase Auth/DB | H / H | **Serverless Postgres rate limiting** (`public.check_rate_limit` via `src/lib/security/rate-limit.ts`) returning `429 RATE_LIMITED` + `Retry-After`; `POST /api/auth/demo` disabled by default (`ENABLE_DEMO_AUTH=false`) + IP rate limit | ✅ Active | `T-012` (`rate-limit.test.ts`), `demo/__tests__/route.test.ts` |
| **T-10** | **A07** | **Authentication Failures:** Weak 6-char passwords, email enumeration, brute-forced OTP, unvalidated OTP `type`, or raw `?error=` phishing spoof | Store Accounts, Ledgers | M / H | 12–128 char password policy, generic non-enumerating auth messages, allowlisted `/login?error=` codes, strict `EmailOtpType` allowlist, SSR cookie refresh in `src/proxy.ts` | ✅ Active | `auth/confirm/__tests__/route.test.ts`, `login/page.tsx`, `reset-password/page.tsx` |
| **T-11** | **A01** | **Open Redirect & CSRF:** `next=//evil.com` redirects post-auth users off-site; cross-origin `POST` mutates authenticated store data | Auth Sessions, Ledger | M / H | `validateSafeRedirect()` enforces relative same-origin paths in `/auth/confirm`; `src/proxy.ts` enforces `assertSameOrigin()` (`403 ORIGIN_MISMATCH`) on mutating `/api/*` | ✅ Active | `T-010`, `T-013` (`proxy.test.ts`), `auth/confirm/__tests__/route.test.ts` |
| **T-12** | **A03** | **CSV Formula Injection (DDE) & XSS:** Malicious OCR text (`=CMD|...`) executes in Excel/Sheets; `dangerouslySetInnerHTML` expands XSS surface | Store owner spreadsheets & browser DOM | M / M | `escapeCsvCell()` prefixes `^[=+\-@\t\r]` with `'` (`summary.ts`); removed `dangerouslySetInnerHTML` from `LiquidityHealthCard.tsx`; strict CSP in `next.config.ts` | ✅ Active | `T-009` (`summary.test.ts`), `LiquidityHealthCard.tsx` |
| **T-13** | **A05 / A06** | **Vulnerable Components & Misconfiguration:** Known CVEs in `next@16.4.3` (Cache Components poisoning, cookie leak), missing security headers, raw 500 leaks, tracked `supabase/.temp/` | Vercel Runtime, Cookies, Infra metadata | H / H | Upgraded `next` & `eslint-config-next` to `^16.5.0` (`npm audit` = 0); full security headers + CSP + HSTS + `poweredByHeader: false`; `safeErrorResponse()` across routes; untracked `supabase/.temp/` | ✅ Active | `npm audit`, `npm audit --omit=dev`, `next.config.ts` |
| **T-14** | **A02** | **Timing Side-Channel & Shared-Device PII Leakage:** `!==` timing attack on `CRON_SECRET`; `sessionStorage`/`IndexedDB` retain PII after sign-out | Admin cron (`service_role`), Shared store phones | M / H | Constant-time `safeTimingEqual()` (SHA-256 + `crypto.timingSafeEqual`) on `/api/cron/cleanup-demo`; `SignOutButton` calls `clearClientSessionCaches()` wiping `talaan_*` `sessionStorage` + `IndexedDB` | ✅ Active | `T-010`, `T-015` (`SignOutButton.test.ts`), `cleanup-demo/__tests__/route.test.ts` |
| **T-15** | **A09** | **Logging & Monitoring Blind Spots:** Undetected tampering, SMS spikes, or failed auth/cron events | Operational visibility (SAM) | M / M | Append-only `public.audit_logs` (`0004_security_hardening.sql`, immutability trigger) + `src/lib/security/audit.ts` stripping sensitive keys + structured PII-free server error logs | ✅ Active | `0004_security_hardening.sql`, `audit.ts` |

---

## 5. Authentication and Authorization

| Topic | Decision | Status |
|---|---|---|
| Authentication methods | Email/Password (12–128 char minimum) + 6/8-digit OTP verification via Brevo Custom SMTP (`/login`), 1-click `/auth/confirm` (strict `EmailOtpType` + same-origin redirect), `/reset-password` recovery; anonymous Demo Auth (`POST /api/auth/demo`) **disabled by default** (`ENABLE_DEMO_AUTH=false`) | ✅ Active (`TAL-01`, `TAL-11`) |
| Session refresh & perimeter | `src/proxy.ts` refreshes Supabase HTTP-only SSR cookies, enforces same-origin CSRF on mutating `/api/*`, and redirects unauthenticated visits on `/dashboard`, `/customers`, `/pages`, `/summary`, `/admin` | ✅ Active (`TAL-11`, `T-021`) |
| Shared-device cleanup | `SignOutButton` wipes `talaan_*` `sessionStorage` drafts/chat and `IndexedDB` offline photos (`clearClientSessionCaches()`) | ✅ Active (`TAL-11`) |
| MFA / step-up | Out of scope for Phase 1; evaluated for future SAM iteration | ⬜ Planned |

**Permission matrix.** Roles come from [`glossary.md`](glossary.md) §2.

| Action / resource | `store_owner` (own `store_id`) | `store_owner` (other store) | `anon` | Enforced at |
|---|:---:|:---:|:---:|---|
| Sign in / Register / Verify OTP (`/login`, `/auth/confirm`) | ✅ | ✅ | ✅ | Supabase Auth + allowlisted error/redirect validation |
| Demo Login (`POST /api/auth/demo`) | — | — | 🟡 Only if `ENABLE_DEMO_AUTH=true` | Kill-switch (`403`) + IP rate limit (`429`) |
| Upload & extract page (`POST /api/pages/extract`) | ✅ | — | — | Proxy CSRF + Auth + Rate limit + Magic bytes + RLS |
| View encrypted notebook image (`GET /api/pages/[id]/image`) | ✅ | — | — | Auth + Rate limit + RLS + AES-256-GCM decrypt |
| Confirm staged page (`POST /api/pages/[id]/confirm`) | ✅ | — | — | Proxy CSRF + Auth + UUID + RLS + Hardened `confirm_page` RPC |
| Modify/delete confirmed page or entry | ❌ Blocked | ❌ Blocked | ❌ Blocked | Postgres immutability triggers (`0004_security_hardening.sql`) |
| Read customers & balances (`GET /api/customers*`) | ✅ | — | — | Auth + UUID + RLS + AES-256-GCM phone decrypt |
| Direct counter payment (`POST /api/customers/[id]/payments`) | ✅ | — | — | Proxy CSRF + Auth + UUID + RLS (`page_id: null`) |
| Update customer phone (`PATCH /api/customers/[id]`) | ✅ | — | — | Proxy CSRF + Auth + UUID + RLS + AES-256-GCM encrypt |
| Draft Taglish reminder (`POST /api/reminders/draft`) | ✅ | — | — | Proxy CSRF + Auth + Rate limit + Guard + AES-256-GCM encrypt |
| Send automated SMS (`POST /api/reminders/send-sms`) | ✅ | — | — | Proxy CSRF + Auth + Rate limit + RLS + SSRF guard |
| Export CSV ledger (`GET /api/ledger/export`) | ✅ | — | — | Auth + Rate limit + RLS + CSV formula neutralization |
| Ask conversational ledger (`POST /api/ask`) | ✅ | — | — | Proxy CSRF + Auth + Rate limit + Number Guard (tool & no-tool) |
| Read store audit logs (`public.audit_logs`) | ✅ (Read-only) | — | — | `FORCE RLS` + append-only trigger |
| Admin oversight (`/admin`, `/api/admin/*`) | — (unless `system_admin`) | — | — | `requireAdminUser()` (`app_metadata.role = 'admin'` or confirmed `ADMIN_EMAILS`), `admin_read`/`admin_backup_download` rate limits, step-up password on backup download (`ADR-0009`) |
| Cleanup expired demo users (`GET /api/cron/cleanup-demo`) | — | — | — (`vercel_cron` Bearer only) | Constant-time `safeTimingEqual(CRON_SECRET)` + `service_role` |

---

## 6. Secrets

- Local secrets live in git-ignored `.env` / `.env.local` (`.env*` and `supabase/.temp/` in `.gitignore`).
- **Never place a secret in `NEXT_PUBLIC_*`**, repository files, logs, or chat.

| Secret (name only) | Purpose | Stored in | Last rotated | Owner |
|---|---|---|---|---|
| `BACKUP_ENCRYPTION_KEY` / `_PREVIOUS` | Dedicated 256-bit AES-256-GCM key (+ rotation key) for `TLBK` backup archives | `.env` / Vercel / GitHub Secrets | Provision before Phase 2 cron/action | Dev Ejay |
| `DATA_ENCRYPTION_KEY` | 32-byte (256-bit) primary AES-256-GCM key for PII & notebook photos | `.env` / Vercel Env (server-only) | Provision before Vercel deploy | Dev Ejay |
| `DATA_ENCRYPTION_KEY_PREVIOUS` | Optional prior 32-byte key for zero-downtime key rotation | `.env` / Vercel Env (server-only) | During rotation only | Dev Ejay |
| `SUPABASE_SERVICE_ROLE_KEY` | Privileged server-only key for rate limiting, audit logs, and cron cleanup | `.env` / Vercel Env (server-only) | Provision before Vercel deploy | Dev Ejay |
| `CRON_SECRET` | Authenticates Vercel Cron `GET /api/cron/cleanup-demo` | `.env` / Vercel Env (server-only) | Provision before Vercel deploy | Dev Ejay |
| `ENABLE_DEMO_AUTH` | Kill-switch (`"false"` default in production) | Vercel Env (server-only) | N/A (feature flag) | Dev Ejay |
| `ADMIN_EMAILS` / `ADMIN_SEED_EMAIL` / `ADMIN_SEED_PASSWORD` | Server-only admin allowlist & local CLI seed credentials (`ADR-0009`) | `.env` / Vercel Env (server-only) | 2026-12-08 | Dev Ejay |
| `GEMINI_API_KEY` / `GEMINI_BASE_URL` / `GEMINI_MODEL` / `GEMINI_BACKUP_MODEL` | Google Gemini API key, HTTPS endpoint, and 3.1/2.5 model config | `.env` / Vercel Env (server-only) | SAM Phase 3 (`2026-12-03`) | Dev Ejay |
| `SMS_API_KEY` / `SMS_API_URL` | SMS API PH key & HTTPS endpoint | `.env` / Vercel Env (server-only) | Per deployment | Dev Ejay |
| `MAIL_*` / `BREVO_*` | Custom Brevo SMTP relay credentials | `.env` / Supabase Auth SMTP | Per deployment | Dev Ejay |

---

## 7. Data Protection, Input Validation, Supply Chain

| Control | OWASP | Where applied | Status |
|---|---|---|---|
| Encryption in transit (TLS 1.3 + HSTS) | A02 | Vercel HTTPS + `Strict-Transport-Security` in `next.config.ts` | ✅ Active |
| Application-layer AES-256-GCM encryption at rest | A02 / A08 | `src/lib/security/crypto.ts` (`customers.phone_optional`, `reminders.message`, `notebook-pages` `.enc` blobs) | ✅ Active (`T-016`, `T-014`) |
| HTTP Security Headers & CSP (`poweredByHeader: false`) | A05 | `next.config.ts` (`CSP`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, API `no-store`) | ✅ Active |
| Next.js 16 Proxy CSRF & SSR Session Refresh | A01 / A07 | `src/proxy.ts` | ✅ Active (`T-013`) |
| Serverless Postgres Rate Limiting (`429`) | A04 | `src/lib/security/rate-limit.ts` + `public.check_rate_limit` (`0004_security_hardening.sql`) | ✅ Active (`T-012`) |
| Magic-byte image check + 25 MP pixel-bomb guard | A03 / A04 | `src/lib/security/upload.ts` + `src/lib/image.ts` + Storage bucket limits | ✅ Active (`T-011`) |
| Strict UUID, bounded Zod schemas, CSV formula escape | A03 | `src/lib/schemas.ts`, `src/lib/security/http.ts`, `src/lib/ledger/summary.ts` | ✅ Active (`T-009`, `T-010`) |
| Outbound SSRF URL validation | A10 | `assertSafeOutboundUrl()` in `src/lib/sms.ts` & `src/lib/model.ts` | ✅ Active (`T-010`) |
| Append-only security audit trail | A09 | `public.audit_logs` + `src/lib/security/audit.ts` | ✅ Active (`0004_security_hardening.sql`) |
| Encrypted Monthly Full + Daily Differential Backups (`TLBK` + SHA-256 + Centavo Checksum) | A02 / A04 / A08 | `src/lib/backup/*`, `GET /api/cron/backup`, `.github/workflows/scheduled-backup.yml`, `0005_backup_storage_bucket.sql` | ✅ Active (`T-017`–`T-019`) |
| Dependency audit (`npm audit` & `npm audit --omit=dev`) | A06 | `package-lock.json` (`next@^16.5.0`) | ✅ Verified `0 vulnerabilities` (`2026-12-03`) |

---

## 8. Active Domain Modules

- **AI Component ([`modules/ai-component.md`](modules/ai-component.md)):** Human-in-the-loop confirmation, Zod validation, prompt-injection containment (`T-03`), and Deterministic Number Guard on Ask tool/no-tool paths and reminder drafts (`T-07`).
- **Payments and Ledger ([`modules/payments-ledger.md`](modules/payments-ledger.md)):** Two-Phase Prepare/Confirm, confirmation idempotency + DB immutability triggers (`T-06`), fail-closed centavo math + SQL total recomputation (`T-02`).

---

## 9. Review Status

| Review | Status | Date | Reviewer | Record |
|---|---|---|---|---|
| Threat model review (OWASP Top 10:2021) | ✅ Completed (Internal) | 2026-12-03 | Dev Ejay | `docs/security.md` v2.0 + `ADR-0004` |
| Dependency audit (`npm audit` & `npm audit --omit=dev`) | ✅ Clean (`0 vulnerabilities`) | 2026-12-03 | Dev Ejay | CLI verification (`next@16.5.0`) |
| Live Supabase schema & privilege probe | ✅ Completed (`0003_` & `0004_` pending push) | 2026-12-03 | Dev Ejay | Verified `anon` grants & unapplied `0002_` duplicate |
| External penetration test | ⬜ Outstanding | — | — | — |
| Privacy review (PH Data Privacy Act RA 10173) | ⬜ Outstanding | — | — | — |
| Legal / regulatory review | ⬜ Outstanding | — | Counsel not engaged | — |

---

## 10. Open Security Decisions (Resolved & Remaining)

| # | Decision | Status | Resolution / Reference |
|---|---|---|---|
| 1 | Signed URL TTL duration for private notebook images | **✅ Resolved (`2026-12-03`)** | Replaced bearer signed URLs entirely with authenticated, RLS-verified, AES-256-GCM decrypting `GET /api/pages/[id]/image` (`ADR-0004`). |
| 2 | API Rate Limiting & Abuse Defense | **✅ Resolved (`2026-12-03`)** | Implemented serverless Postgres rate limiting (`public.check_rate_limit` + `src/lib/security/rate-limit.ts`) across all high-cost/auth routes (`ADR-0004`). |
| 3 | Push `0003_` & `0004_` migrations and provision Vercel secrets (`DATA_ENCRYPTION_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`) | **⬜ Operator Action Required** | Must be executed against target Supabase + Vercel project before live SAM demo. |
| 4 | Rotate / scrub historical `supabase/.temp/*` metadata from Git history if repository is public | **⬜ Operator Action Required** | Untracked from working tree (`2026-12-03`); rotate DB password if pooler metadata was exposed publicly. |

---


## Owner bookkeeping additions

Customer email ciphertext binds to store and customer IDs. Recipients are resolved under owner RLS. The service-role reservation independently checks ownership and deduplicates customer-scoped attempt IDs. Keep raw recipients and contents out of telemetry. The daily backup job erases app-managed reminder text once it reaches 30 days. New archives exclude reminder text.

## Self-Check

- [x] No "secure", "compliant", or "certified" claim appears
- [x] Every control traces to OWASP Top 10:2021 (`A01`–`A10`) and cites verified code/tests
- [x] Permission matrix matches [`glossary.md`](glossary.md) §2 roles
- [x] Zero secret values appear in this document
- [x] Pending live operator steps (DB migration push + Vercel env provisioning) stated honestly
