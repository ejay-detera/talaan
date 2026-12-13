# API Reference: Talaan

**Project:** Talaan — Notebook-to-Ledger Agent for Sari-Sari Stores
**Date:** 2026-10-27
**Version:** 1.0
**Owner:** Dev Ejay
**Status:** Active
**Source of truth:** [`foundation.md`](foundation.md)
**Related:** [SDD](sdd.md) · [SAD](sad.md) · [Data model](data-model.md) · [Security](security.md) · [Test plan](test-plan.md) · [Grounding](grounding.md)

---

> **As-built authority (`2026-12-03`).** All endpoints below (`API-01`–`API-10`, `CRON-01`, `AUTH-01`) are implemented in `src/app/api/` and `src/app/auth/`, validated by Zod (`src/lib/schemas.ts`), protected by `src/proxy.ts` CSRF/Origin checks, rate-limited via Postgres RPC (`src/lib/security/rate-limit.ts`), and served with `Cache-Control: no-store, private`.

---

## 1. Conventions

| Topic | Rule |
|---|---|
| Base URL | `/api` (Next.js App Router Route Handlers under `src/app/api/`) |
| Versioning | Unversioned internal App Router endpoints (`/api/pages/*`, `/api/customers/*`, `/api/reminders/*`) |
| Auth | Supabase Auth session cookie / Bearer JWT verified server-side; requires `store_owner` role ([`security.md`](security.md) §5) |
| Content type | `multipart/form-data` for image upload (`API-01`); `application/json` for all other requests and responses |
| Idempotency | `API-02` (`POST /api/pages/[id]/confirm`) checks `pages.status !== 'confirmed'` so confirming an already-confirmed `page_id` returns `409 ALREADY_CONFIRMED` and never duplicates ledger entries |
| Rate limits | Postgres-backed fixed-window rate limiter (`public.check_rate_limit` via `src/lib/security/rate-limit.ts`, OWASP A04): `extract` (10/10m), `send_sms` (5/15m), `draft_reminder` (20/10m), `ask` (30/10m), `export` (10/10m), `demo_auth` (5/1h per IP), `image_read` (60/1m). Returns `429 RATE_LIMITED` with `Retry-After`. |
| CSRF & Caching | `src/proxy.ts` enforces same-origin `Origin`/`Host` matching on state-changing `/api/*` requests (excluding Bearer `/api/cron/*`, returning `403 ORIGIN_MISMATCH`); `next.config.ts` sets `Cache-Control: no-store, private` on `/api/:path*`. |
| Error envelope | Sanitized `{ "error": { "code": "ERROR_CODE", "message": "Plain-language explanation" } }` (`safeErrorResponse`, OWASP A05 — never exposes raw DB/SDK stack details) |
| Numbers & Money | JSON payloads carry Peso amounts as numbers rounded to 2 decimal places (`36.00`), validated by Zod and converted immediately to integer centavos (`3600`) inside `src/lib/ledger/` before any calculation; stored in Postgres as `numeric(10,2)` |

---

## 2. Endpoint Index

| ID | Method | Path | Role | Purpose | Status | Idempotent | Tests |
|---|---|---|---|---|---|:---:|---|
| **API-01** | `POST` | `/api/pages/extract` | `store_owner` | **Phase 1 (`Prepare`):** Upload notebook photo, run `sharp` prep, invoke vision model (`extract_rows` / `flag_unreadable`), run deterministic discrepancy check (`src/lib/ledger`), and stage unconfirmed rows | ✅ Built (`TAL-02`, `TAL-05`) | No (creates new `page`) | `T-001`, `T-002`, `T-003` |
| **API-02** | `POST` | `/api/pages/[id]/confirm` | `store_owner` | **Phase 2 (`Confirm`):** Validate human-reviewed rows & customer links, re-verify centavo math in `src/lib/ledger`, and atomically commit `confirmed_by_user = true` & `pages.status = 'confirmed'` via Postgres RPC | ✅ Built (`TAL-05`) | **Yes** (by `page_id`) | `T-005` |
| **CRON-01** | `GET` | `/api/cron/cleanup-demo` | `vercel_cron` | **Scheduled Cleanup:** Delete expired anonymous demo users (>7 days) and remove associated Storage objects | ✅ Built (`TAL-05`, `TAL-11`) | **Yes** | `demo-cleanup.test.ts` |
| **CRON-02** | `GET` | `/api/cron/backup` | `vercel_cron` | **Scheduled Encrypted Backup:** Create & verify Monthly Full (day 1) or Daily Differential (days 2–31) `TLBK` archive in `system-backups` and prune expired chains (`ADR-0005`) | ✅ Built (`TAL-12`) | **Yes** | `T-019` (`cron/backup/__tests__/route.test.ts`) |
| **API-03** | `GET` | `/api/customers` & `/api/customers/[id]/balance` | `store_owner` | List store customers with deterministic *utang* balances (`sum(credit) - sum(payment)` from confirmed entries) and itemized history | ✅ Built (`TAL-06`) | Yes | `T-006` |
| **API-04** | `POST` | `/api/reminders/draft` | `store_owner` | Generate a polite Taglish payment reminder draft (`friendly` / *Malumanay` or `firm` / *Pormal*) from confirmed unpaid entries using `src/lib/model.ts` (`draft_reminder`) | ✅ Built (`TAL-06`) | No (creates new draft) | `T-007` |
| **API-05** | `GET` | `/api/ledger/export` | `store_owner` | Export all confirmed store ledger entries as a UTF-8 BOM CSV attachment (`text/csv; charset=utf-8`) | ✅ Built (`US-08`) | Yes | `T-009` |
| **API-06** | `POST` | `/api/reminders/send-sms` | `store_owner` | Send real-time SMS reminder via SMS API PH (`https://smsapiph.netlify.app`), formatting phone numbers to E.164 and recording delivery status | ✅ Built (`TAL-06`) | No | `send-sms/route.test.ts`, `sms.test.ts` |
| **API-07** | `PATCH` | `/api/customers/[id]` | `store_owner` | Update customer phone number and metadata under store RLS isolation | ✅ Built (`TAL-06`) | Yes | `customers/[id]/__tests__/route.test.ts` |
| **API-08** | `POST` | `/api/customers/[id]/payments` | `store_owner` | Record counter cash payment directly against customer ledger, updating balance atomically | ✅ Built (`US-11`) | No | `payments/route.test.ts` |
| **API-09** | `POST` | `/api/ask` | `store_owner` | Conversational ledger query agent with SSE stream output and Deterministic Hallucination Guard (`src/lib/ask/guard.ts`) | ✅ Built (`US-15`) | No | `agent.test.ts`, `guard.test.ts` |
| **API-10** | `GET` | `/api/pages/[id]/image` | `store_owner` | Authenticated, RLS-verified, rate-limited AES-256-GCM decrypting image stream replacing bearer signed URLs (OWASP A01/A02) | ✅ Built (`TAL-11`) | Yes | `T-014` (`image/__tests__/route.test.ts`) |
| **AUTH-01** | `GET` | `/auth/confirm` | `anon` / `store_owner` | 1-click token hash confirmation with strict OTP `type` allowlist & same-origin redirect validation (OWASP A01/A07) | ✅ Built (`TAL-01`, `TAL-11`) | Yes | `auth/confirm/__tests__/route.test.ts` |
| **AUTH-02** | `POST` | `/api/auth/demo` | `anon` (gated) | Anonymous demo store sign-in — **disabled by default** (`403 DEMO_DISABLED` unless `ENABLE_DEMO_AUTH=true`), IP rate-limited (5/hr) | ✅ Hardened (`TAL-11`) | No | `auth/demo/__tests__/route.test.ts` |

---

## 3. Reference Endpoints

### API-01 — Prepare & Extract Notebook Page (`POST /api/pages/extract`) ✅

**Request** — `POST /api/pages/extract` (`multipart/form-data`)
- `file`: Image file (`image/jpeg`, `image/png`, `image/webp`, max 10 MB)
- `store_id` (optional if owner has a single default store)

**Server sequence**
1. Authenticate `store_owner` via Supabase Auth; verify `store_id` ownership under RLS.
2. Pre-process `file` with `sharp` (`src/lib/image.ts`: EXIF auto-orient, resize max width/height, normalize contrast).
3. Upload processed image to private Supabase Storage bucket `notebook-pages/{store_id}/{page_id}.jpg` and insert `pages` row (`status = 'processing'`).
4. Call `src/lib/model.ts` (`createChatCompletionWithFallback` invoking `gemini-3.1-flash-lite` primary with automatic `gemini-2.5-flash` backup), recording elapsed `latency_ms` and the responding `model`.
5. If model calls `flag_unreadable(region, reason)`: update `pages` (`status = 'retake_requested'`, `retake_reason`, `model`, `latency_ms`) and return `200 OK` with retake guidance.
6. If model calls `extract_rows`: validate arguments with `PageExtractionSchema` (Zod).
7. Pass validated rows and `written_total` to `src/lib/ledger/math.ts` to compute `line_discrepancy` (`quantity * unit_price !== amount`), `computed_total`, `has_page_discrepancy` (`computed_total !== written_total`), and `needs_review` (`confidence < 0.80 || line_discrepancy`).
8. Run `src/lib/ledger/match.ts` to suggest matching `customer_id`s from existing store `customers`.
9. Insert staged rows into `entries` (`confirmed_by_user = false`) and update `pages` (`status = 'needs_review'`, `written_total`, `computed_total`, `has_page_discrepancy`, `model`, `latency_ms`).
10. Return `200 OK` with the staged page, entries, and discrepancy summary.

**Response `200 OK` (`needs_review` state)**

```json
{
  "page": {
    "id": "b3f1c2d4-8a9e-4f1b-9c2d-1a2b3c4d5e6f",
    "status": "needs_review",
    "page_date": "2026-10-27",
    "written_total": 840.0,
    "computed_total": 820.0,
    "has_page_discrepancy": true,
    "discrepancy_diff": -20.0,
    "model": "muse-glimmer",
    "latency_ms": 4820
  },
  "entries": [
    {
      "id": "e1a2b3c4-5d6e-4f7a-8b9c-0d1e2f3a4b5c",
      "extracted_customer_name": "Aling Nena",
      "matched_customer_id": "c9d8e7f6-5a4b-4c3d-8e2f-1a0b9c8d7e6f",
      "item": "Lucky Me Pancit Canton",
      "quantity": 3,
      "unit_price": 12.0,
      "amount": 36.0,
      "entry_type": "credit",
      "line_discrepancy": false,
      "confidence": 0.92,
      "needs_review": false,
      "confirmed_by_user": false
    }
  ]
}
```

---

### API-02 — Confirm Staged Page into Ledger (`POST /api/pages/[id]/confirm`) ✅

**Request** — `POST /api/pages/[id]/confirm` (`application/json`)

```json
{
  "written_total": 840.0,
  "entries": [
    {
      "id": "e1a2b3c4-5d6e-4f7a-8b9c-0d1e2f3a4b5c",
      "customer_id": "c9d8e7f6-5a4b-4c3d-8e2f-1a0b9c8d7e6f",
      "new_customer_name": null,
      "item": "Lucky Me Pancit Canton",
      "quantity": 3,
      "unit_price": 12.0,
      "amount": 36.0,
      "entry_type": "credit"
    }
  ]
}
```

**Server sequence**
1. Authenticate `store_owner`; load `pages` row by `id` under RLS.
2. If `pages.status === 'confirmed'`, return `409 ALREADY_CONFIRMED`.
3. Validate request body with `ConfirmPageSchema` (Zod); ensure every `'credit'` and `'payment'` row specifies either an existing `customer_id` or a `new_customer_name` to create.
4. Re-compute `computed_total` and `line_discrepancy` deterministically in `src/lib/ledger/math.ts`.
5. In a DB transaction: create any new `customers`, update `entries` with final values and `confirmed_by_user = true`, and update `pages` (`status = 'confirmed'`, `computed_total`, `confirmed_at = now()`).
6. Return `200 OK` with updated page status and affected customer balances.

---

### API-03 — Customer Balances & History (`GET /api/customers`, `GET /api/customers/[id]/balance`) ✅

**List Request** — `GET /api/customers`
Returns store customers with deterministic balances (`sum(credit) - sum(payment)` from confirmed entries only) and active debt flags.

**Detail Request** — `GET /api/customers/[id]/balance`
Returns a specific customer's profile, exact centavo balance, and itemized entry history (`credit` purchases and `payment` credits).

---

### API-04 — Draft Taglish Reminder (`POST /api/reminders/draft`) ✅

**Request** — `POST /api/reminders/draft` (`application/json`)

```json
{
  "customer_id": "c9d8e7f6-5a4b-4c3d-8e2f-1a0b9c8d7e6f",
  "tone": "friendly"
}
```

**Response `200 OK`**

```json
{
  "reminder": {
    "id": "f4e3d2c1-b0a9-4876-9543-210fedcba987",
    "customer_id": "c9d8e7f6-5a4b-4c3d-8e2f-1a0b9c8d7e6f",
    "customer_name": "Aling Nena",
    "balance": 340.0,
    "tone": "friendly",
    "message": "Magandang araw po Aling Nena! Paalala lang po sa inyong listahan sa tindahan (3 Lucky Me ₱36.00 at iba pa), bale ₱340.00 po lahat. Salamat po!",
    "model": "muse-glimmer"
  }
}
```

---

## 4. Error Catalog

| Code | HTTP | Meaning | Client action |
|---|---:|---|---|
| `UNAUTHORIZED` | `401` | Missing or expired Supabase Auth session | Redirect to `/login` |
| `FORBIDDEN` | `403` | Authenticated user does not own the requested `store_id` or `page_id` | Show permission error |
| `VALIDATION_ERROR` | `400` | Request payload or LLM output failed Zod validation | Show field-level validation message or retry extraction |
| `MISSING_CUSTOMER_LINK` | `400` | A `'credit'` or `'payment'` row is being confirmed without a linked or new customer | Highlight the customer dropdown on that row |
| `INVALID_ID` | `400` | Path or body UUID parameter failed strict UUID validation (OWASP A03) | Show invalid record state |
| `ORIGIN_MISMATCH` | `403` | Cross-origin state-changing request rejected by `src/proxy.ts` (OWASP A01 CSRF) | Reload page from canonical origin |
| `DEMO_DISABLED` | `403` | `POST /api/auth/demo` called while `ENABLE_DEMO_AUTH` is not `"true"` (OWASP A04/A07) | Direct user to Email/Password `/login` |
| `RATE_LIMITED` | `429` | Per-user or per-IP rate limit exceeded (`Retry-After` header set; OWASP A04) | Respect cooldown before retrying |
| `ALREADY_CONFIRMED` | `409` | `POST /api/pages/[id]/confirm` called on a page already in `status = 'confirmed'` | Refresh page state and show confirmed ledger |
| `INVALID_PAGE_STATE` | `409` | `POST /api/pages/[id]/confirm` called on a page not in `status = 'needs_review'` | Return to dashboard or retake photo |
| `MODEL_TIMEOUT` | `504` | Kaggle `llama-server` tunnel or model inference exceeded timeout | Offer retry button; check Kaggle tunnel runbook (`RB-01`, `RB-02`) |

---

## 5. Events and Webhooks

None. Talaan uses synchronous HTTP Route Handlers.

---

## 6. External APIs Consumed

| Service | Version | Used for | Auth | Docs and pinned version |
|---|---|---|---|---|
| **Google Gemini API (`gemini-3.1-flash-lite` + `gemini-2.5-flash`)** | OpenAI-compatible `/v1beta/openai/` | Vision extraction, Taglish reminder & Ask tool calling (`ADR-0006`) | `Bearer ${GEMINI_API_KEY}` | [`evidence.md`](evidence.md) §5 |
| **Supabase API** | REST / Storage / Auth v2 | Database persistence, RLS auth, private Storage bucket | Supabase JWT / Service key | [`evidence.md`](evidence.md) §5 |
| **Brevo Custom SMTP Relay** | SMTP over TLS (Port 587) | Transactional email delivery for 6-digit OTP verification and password recovery | `AUTH LOGIN` (`MAIL_USERNAME` / `MAIL_PASSWORD`) | [`evidence.md`](evidence.md) §5 |
| **SMS API PH** | REST v1 | Automated SMS payment reminder dispatch (`src/lib/sms.ts`) | `Bearer ${SMS_API_KEY}` / Query token | [`evidence.md`](evidence.md) §5 |

---

## 7. Change Policy

Any change to an endpoint request/response shape must update `src/lib/schemas.ts`, `src/types/ledger.ts`, and this document in the same commit, and pass contract tests in [`test-plan.md`](test-plan.md) §1.

---


## Owner bookkeeping additions

`PATCH /api/customers/[id]` accepts optional `phone`, `email`, or `credit_limit` and accepts null to clear a field. The counter-payment and page-confirmation routes can return `409 OVERPAYMENT_REVIEW` with the server-calculated excess and, for a page, a zero-based row index. Resubmit the reviewed `unapplied_amount` to save. To apply held credit, send `apply_from` and `amount` through the counter-payment route.

`POST /api/reminders/send-email` takes `customer_id` and `preview: true` for the statement, quota, and `preview_token`. Send with `customer_id`, `preview_token`, and a UUID `request_id`. SMS accepts the same UUID field. Shared quota and cooldown return 429. A stale preview or unknown send returns 409. `POST /api/catalog` accepts `kind: item` with store ID, name, retail price, and unit cost, or `kind: history` with entry ID, original unit cost, and verified receipt reference.

## Admin Oversight Endpoints (`ADR-0009`)

All `/api/admin/*` routes fail closed behind `requireAdminUser()` (`app_metadata.role === "admin"` or email-confirmed match in `ADMIN_EMAILS`), enforce `Cache-Control: no-store`, and log access to `public.audit_logs`.

- `GET /api/admin/audit-logs` (`T-022`): Paginated, filtered (`action`, `status`, `storeId`, `from`, `to`) read-only query over `audit_logs` (`admin_read` rate limit).
- `GET /api/admin/backups` (`T-023`): Lists `.talaan.enc` archives in private bucket `system-backups` and returns `lastBackedUpAt` timestamp.
- `POST /api/admin/backups/[filename]/download` (`T-023`): Validates `parseBackupFilename(filename)` and step-up `password` via Supabase Auth (`admin_backup_download` rate limit: `5 / 600s`), then streams raw `.talaan.enc` (`application/octet-stream`, `Content-Disposition: attachment`).
- `GET /api/admin/stores` (`T-024`): Lists all stores with owner email, counts, and centavo-exact `net_utang` (`GET`-only).
- `GET /api/admin/stores/[id]` (`T-024`): Returns a store's read-only ledger (`entries`, `customers` with `has_phone`/`has_email` booleans only and zero raw PII/ciphertext, `pages`, totals; `GET`-only).

## Self-Check

- [x] Every endpoint in §2 is honestly marked `⬜ Planned` with sprint story and test IDs
- [x] Error codes match the Two-Phase Split and Kaggle tunnel failure modes
- [x] No secret or real credential appears in any example
