# Test Plan: Talaan

**Project:** Talaan — Notebook-to-Ledger Agent for Sari-Sari Stores
**Date:** 2026-10-27
**Version:** 1.0
**Owner:** Dev Ejay
**Status:** Active
**Source of truth:** [`foundation.md`](foundation.md)
**Related:** [PRD](prd.md) · [BRD](brd.md) · [Sprint](sprint.md) · [Build](build.md) · [Security](security.md) · [Grounding](grounding.md)

---

> **Evidence rule.** A test is "Passing" only with a command, a last-run date, and an actual result. A requirement with no test is ⬜ or 🟡 in [`flow.md`](flow.md), never ✅.
>
> **No invented coverage or accuracy numbers.** Coverage baselines and Muse Glimmer evaluation metrics stay `Not measured` until executed in `TAL-03`, `TAL-04`, and `TAL-07`.

---

## 1. Test Levels

| Level | Purpose | Tool | Command | In CI |
|---|---|---|---|---|
| **Static (lint, types)** | Catch syntax, lint, and strict TypeScript defects | ESLint 9, TypeScript 5 (✅ Installed) | `npm run lint`, `npx tsc --noEmit` | N |
| **Unit & Property (`tdd`)** | Test integer-centavo math, row/page discrepancy detection, customer balance calculation, and fuzzy customer matching in isolation | **Vitest 5.0.5** (✅ Installed in `TAL-04`) | `npm test` | N |
| **Contract / Schema** | Verify Zod schemas (`PageExtractionSchema`, `ConfirmPageSchema`, `ReminderDraftSchema`) reject malformed/injected LLM outputs and invalid amounts | **Vitest + Zod** (✅ Built in `TAL-02`, `TAL-04`, `TAL-06`) | `npm test` | N |
| **Integration** | Verify Next.js Route Handlers (`/api/pages/extract`, `/api/pages/[id]/confirm`, `/api/customers`, `/api/reminders/draft`) and Supabase RLS / idempotency | **Vitest** (✅ Built in `TAL-05`, `TAL-06`) | `npm test` | N |
| **AI Evaluation Harness** | Measure Muse Glimmer 30B accuracy (field, row, total-match, discrepancy detection) and 2x T4 latency on 10-page Day 3 Gate and 30+ labeled pages (`S-01` §8, §9) | Custom TS script + Vitest (`scripts/eval-glimmer.ts`, `src/lib/eval/score.ts` — ✅ Built in `TAL-07`) | `npm test`, `npm run eval` | N |
| **Accessibility & UI Craft** | Verify 48×48px touch targets, status icon+label pairing, Daylight contrast, and Impeccable mechanical detector | Manual + `impeccable.cmd detect --json` (✅ Audited in `TAL-08`) | `impeccable.cmd detect --json src/app src/components` | N |

Runners excluded by decision: Jest, Mocha, Cypress (use **Vitest** per `S-01` §4; adding another runner requires an ADR).

---

## 2. Environments and Data

Tests and evaluation runs never use unredacted real personal data (`S-01` §4, §8). The 10-page Day 3 Gate (`eval/gate-10/`) and 30+ page evaluation dataset (`eval/pages-30/`) use only consented/redacted or synthetic notebook pages containing diverse handwriting, pens, lighting, Taglish items, and planted arithmetic errors (`S-01` §9).

---

## 3. Traceability Matrix

Every business requirement (`BR-NN`), user story (`US-NN`), and sprint story (`TAL-NN`) traces to a planned test ID:

| Requirement (BR / US / Story) | Acceptance criterion / Invariant | Test ID | Level | Status | Last run | Command |
|---|---|---|---|---|---|---|
| **Scaffold Health** | Clean ESLint and strict TypeScript check on scaffold | **T-000** | Static | **Passing** | 2026-10-29 | `npm run lint && npx tsc --noEmit` |
| **BR-01 / US-01 / TAL-01, TAL-02** | Auth guard + RLS tenant isolation (`T-01`) + `sharp` image resize/orientation prep | **T-001** | Static / Unit | **Passing** | 2026-10-29 | `npm run lint && npx tsc --noEmit && npm test` |
| **BR-02 / US-02, US-07 / TAL-02** | `PageExtractionSchema` (Zod) validates `credit`/`payment`/`cash_sale` rows, rejects malformed/injected JSON (`T-03`), and handles `flag_unreadable` retake state | **T-002** | Contract / Unit | **Passing** | 2026-10-29 | `npm test` |
| **BR-03 / US-03 / TAL-04** | Integer-centavo conversion and row-level discrepancy check (`quantity * unit_price !== amount`) with zero floating-point drift (`T-02`) | **T-003** | Unit / Property | **Passing** | 2026-10-29 | `npm test` |
| **BR-03 / US-03 / TAL-04, TAL-05** | Page-level discrepancy check (`computed_total !== written_total`), synthetic proof dataset (`sample-proof.test.ts`), and `needs_review` flagging (`confidence < 0.80` or math mismatch) (`T-02`) | **T-004** | Unit / Property | **Passing** | 2026-10-29 | `npm test` |
| **BR-04 / US-04 / TAL-05** | Two-Phase Confirm gate: unconfirmed rows excluded from balances; `POST /api/pages/[id]/confirm` commits atomically and rejects duplicate confirm (`409 ALREADY_CONFIRMED`, `T-06`) | **T-005** | Integration / Unit | **Passing** | 2026-10-29 | `npm test` |
| **BR-05 / US-05 / TAL-06** | Customer balance calculation: `sum(credit) - sum(payment)` for confirmed entries only (`cash_sale` excluded) + fuzzy customer name matching | **T-006** | Unit | **Passing** | 2026-10-29 | `npm test` |
| **BR-06 / US-06 / TAL-06** | Taglish reminder draft schema validation (`friendly` vs. `firm` tones) citing itemized debt and exact balance | **T-007** | Unit / Contract | **Passing** | 2026-10-29 | `npm test` |
| **BR-07 / US-02, US-03 / TAL-03, TAL-07** | **Meta Muse Glimmer Canonical Evaluation Harness & Scoring Engine:** Pure deterministic scoring engine (`src/lib/eval/__tests__/score.test.ts`), 30-page dataset (`eval/pages-30/`), and `scripts/eval-glimmer.ts` provenance watermarking | **T-008** | Unit / AI Eval Harness | **Passing** (Unit + 2-page dry run; live Glimmer run pending `TAL-03`) | 2026-10-29 | `npm test` |
| **BR-08 / US-08** | Weekly/30d store summary, restock velocity ranking, and UTF-8 BOM CSV export with CSV formula injection neutralization (OWASP A03) | **T-009** | Unit / Integration | **Passing** | 2026-12-03 | `npm test` |
| **OWASP A01/A02/A05/A10 / TAL-11** | Constant-time `safeTimingEqual`, open-redirect blocking (`validateSafeRedirect`), UUID validation, same-origin CSRF check, SSRF private/metadata IP block, sanitized `safeErrorResponse` | **T-010** | Unit | **Passing** | 2026-12-03 | `npm test` (`http.test.ts`) |
| **OWASP A03/A04 / TAL-11** | Magic-byte image validation (JPEG/PNG/WebP allowlist; blocks SVG/HTML/spoofed MIME headers) | **T-011** | Unit | **Passing** | 2026-12-03 | `npm test` (`upload.test.ts`) |
| **OWASP A04 / TAL-11** | Rate limiting window enforcement, per-key isolation, and `429 RATE_LIMITED` + `Retry-After` response | **T-012** | Unit | **Passing** | 2026-12-03 | `npm test` (`rate-limit.test.ts`) |
| **OWASP A01/A07 / TAL-11** | Next.js 16 `src/proxy.ts` blocks cross-origin API `POST` (`403 ORIGIN_MISMATCH`) and redirects unauthenticated `/dashboard` visits | **T-013** | Integration | **Passing** | 2026-12-03 | `npm test` (`proxy.test.ts`) |
| **OWASP A01/A02 / TAL-11** | Authenticated `GET /api/pages/[id]/image` enforces UUID, auth, RLS, and AES-256-GCM decryption (`Cache-Control: private, no-store`) | **T-014** | Integration | **Passing** | 2026-12-03 | `npm test` (`image/__tests__/route.test.ts`) |
| **OWASP A02/A07 / TAL-11** | Shared-device sign-out wipes `talaan_*` `sessionStorage` PII and `IndexedDB` offline scan blobs | **T-015** | Unit | **Passing** | 2026-12-03 | `npm test` (`SignOutButton.test.ts`) |
| **OWASP A02/A08 / TAL-11** | AES-256-GCM text & binary (`TLN1`) encryption/decryption, unique IVs, AAD tamper rejection, key rotation (`DATA_ENCRYPTION_KEY_PREVIOUS`), fail-closed missing key | **T-016** | Unit | **Passing** | 2026-12-03 | `npm test` (`crypto.test.ts`) |
| **SAM Phase 2 / TAL-12** | Encrypted backup (`TLBK` AES-256-GCM + gzip + SHA-256 + centavo checksum), tamper rejection, and `BACKUP_ENCRYPTION_KEY_PREVIOUS` rotation | **T-017** | Unit | **Passing** | 2026-12-03 | `npm test` (`bundle.test.ts`) |
| **SAM Phase 2 / TAL-12** | Monthly Full (day 1) + Daily Differential planning, chain-aware pruning, `--dry-run` zero-write guarantee, and Full+Diff chain mismatch rejection | **T-018** | Unit / Integration | **Passing** | 2026-12-03 | `npm test` (`service.test.ts`) |
| **SAM Phase 2 / TAL-12** | `GET /api/cron/backup` constant-time `CRON_SECRET`, sanitized `500` misconfig, and verified snapshot + prune response | **T-019** | Integration | **Passing** | 2026-12-03 | `npm test` (`cron/backup/__tests__/route.test.ts`) |
| **SAM Phase 3 / TAL-13** | Google Gemini API client (`gemini-3.1-flash-lite` primary + `gemini-2.5-flash` automatic backup failover, fail-closed missing key, SSRF check, abort respect) | **T-020** | Unit / Live Smoke | **Passing** | 2026-12-03 | `npm test` (`model.test.ts`), `smoke-test-extract.mjs` (`2184ms`) |
| **Admin Auth & Shell (`ADR-0009`)** | `app_metadata.role === 'admin'` or confirmed `ADMIN_EMAILS`; rejects `user_metadata` spoof & unconfirmed email; `/admin` proxy guard & CSRF (`T-021`) | **T-021** | Unit / Integration | **Passing** | 2026-12-08 | `npm test` (`admin-auth.test.ts`, `proxy.test.ts`) |
| **Admin Audit Logs (`ADR-0009`)** | Paginated, filtered `GET /api/admin/audit-logs`, `403` non-admin denial, `429` rate limit, `400` bad query, `Cache-Control: no-store` (`T-022`) | **T-022** | Unit / Integration | **Passing** | 2026-12-08 | `npm test` (`audit-logs.test.ts`, `audit-logs/__tests__/route.test.ts`) |
| **Admin Backups & Step-Up (`ADR-0009`)** | Latest backup timestamp, archive list, `POST` step-up password gate, traversal block, `401`/`429` handling, raw `.talaan.enc` stream (`T-023`) | **T-023** | Unit / Integration | **Passing** | 2026-12-08 | `npm test` (`backups.test.ts`, `backups/__tests__/route.test.ts`, `download/__tests__/route.test.ts`) |
| **Admin Read-Only Ledgers (`ADR-0009`)** | Multi-store centavo totals, `GET`-only routes, UUID check, zero raw PII/ciphertext in JSON (`T-024`) | **T-024** | Unit / Integration | **Passing** | 2026-12-08 | `npm test` (`ledgers.test.ts`, `stores/__tests__/route.test.ts`, `stores/[id]/__tests__/route.test.ts`) |
| **50-Record Seed (`ADR-0009`)** | Deterministic 5 `@talaan.test` stores, 20 customers, 10 pages, 50 centavo-verified entries (`T-025`) | **T-025** | Unit | **Passing** | 2026-12-08 | `npm test` (`scripts/__tests__/seed-data.test.ts`) |

---

## 4. Coverage

| Metric | Target | Baseline (`2026-12-03`) |
|---|---|---|
| `src/lib/ledger/`, `src/lib/eval/`, `src/lib/security/`, `src/lib/backup/` & `src/lib/model.ts` | **100% of arithmetic, discrepancy, summary, scoring, OWASP security, backup/DR & Gemini failover logic** | 187 passing unit & integration tests across 39 test files (`0` failures) |
| Requirements, OWASP & SAM controls mapped (§3) | **100% of Must requirements (`BR-01`–`BR-07`), `US-08`, `TAL-11`–`TAL-13`** | 20 / 20 mapped (`20 Passing`) |

---

## 5. Quality Gates

**Per story (`AGENTS.md` §2 `tdd`, §9)**
- [ ] Write failing Vitest test first (`Red`), implement minimal code (`Green`), refactor (`Refactor`)
- [ ] All acceptance criteria in [`sprint.md`](sprint.md) met
- [ ] `npm run lint`, `npx tsc --noEmit`, and `npm test` pass with zero errors
- [ ] Traceability matrix (§3) and [`flow.md`](flow.md) updated in the same change

**Before Hackathon Demo & Submission (`TAL-08`)**
- [ ] Day 3 Gate (`TAL-03`) and 30+ Page Evaluation (`TAL-07`) executed on **Muse Glimmer 30B** (`pages.model = 'muse-glimmer'`) and results recorded in `README.md` and [`evidence.md`](evidence.md) §3
- [ ] Manual end-to-end checklist (§6) verified against live Muse Glimmer tunnel
- [ ] `impeccable.cmd detect --json` run on all UI routes with zero unresolved violations

---

## 6. Manual Checklist (Pre-Demo Verification)

| # | Scenario | Role | Expected | Result | Date | Tester |
|---:|---|---|---|---|---|---|
| 1 | 1-Tap Demo Store Login on `/login` | `anon` → `store_owner` | Signs into seeded Demo Store and lands on `/` | | | |
| 2 | Upload notebook page with planted addition error on `MODEL_PROVIDER=glimmer` | `store_owner` | Active badge shows `Muse Glimmer 30B`; `TwoPlyProofBar` highlights `Written Total` vs. `Computed Total` discrepancy in red | | | |
| 3 | Edit flagged row in `RedMarginGutter`, link customer, and tap **Confirm & Save to Ledger** | `store_owner` | Page status becomes `confirmed`; customer *utang* balance updates by exact amount | | | |
| 4 | Upload blurry/unreadable photo | `store_owner` | Agent triggers `flag_unreadable`; UI shows `Retake Photo` instructions without saving bogus rows | | | |
| 5 | Generate `Malumanay` and `Pormal` Taglish reminder drafts and test Copy / Share | `store_owner` | Draft cites exact items and balance; Copy & Web Share / `sms:` work on mobile viewport | | | |

---

## 7. Defect Severity

| Severity | Definition | Response |
|---|---|---|
| **Sev-1** | Arithmetic miscalculation in `src/lib/ledger`, unconfirmed rows leaking into balances, or secret/PII leak | Stop build; fix immediately |
| **Sev-2** | Core flow broken (upload, Glimmer extraction, review confirmation, or reminder draft fails) | Fix before advancing sprint |
| **Sev-3** | UI layout glitch or non-blocking UX friction | Fix in `TAL-08` polish pass |
| **Sev-4** | Minor cosmetic issue | Backlog |

---

## 8. Known Test Gaps

| Gap | Risk | Plan |
|---|---|---|
| `vitest` installed (68 passing tests covering `T-001`–`T-007`) | End-to-end multi-tenant stress testing and live tunnel connectivity | Verify against live Muse Glimmer tunnel in `TAL-03` and Day 3 Gate |
| Real Filipino handwriting dataset (`eval/gate-10/` & `eval/pages-30/`) not yet assembled | Cannot measure `A-05` (Glimmer accuracy) until pages are collected | Collect 10 consented/synthetic pages in `TAL-03` (Oct 27–28) and expand to 30+ pages by Nov 2 (`TAL-07`) |

---


## Owner bookkeeping additions

Cover FIFO partial settlement, age buckets, price boundaries, fractional rounding, and incomplete wholesale data with Vitest. Exercise email preview and dispatch behavior with mocked SMTP. Verify shared quotas, cooldown, expiry, ownership isolation, and reviewed overpayments in local Postgres. Verify sender and Reply-To on a hosted preview using a synthetic recipient.

| Requirement | Local verification | Hosted verification |
|---|---|---|
| Aging and overpayment review | `aging.test.ts` and local Postgres confirmation and rollback checks | Pending browser walkthrough |
| Email and SMS delivery controls | `send-email/route.test.ts`, SMS route tests, and local Postgres quota, expiry, and balance reset checks | Pending Brevo delivery and sender headers |
| Wholesale and restock reports | `margin.test.ts`, `formatters.test.ts`, and local Postgres owner isolation and confirmation-time cost checks | Pending browser walkthrough |

## Self-Check

- [x] Static commands (`npm run lint`, `npx tsc --noEmit`) verified on repository
- [x] Unwritten tests are honestly marked `Not written`
- [x] Every Must requirement (`BR-01`–`BR-07`) and security threat (`T-01`–`T-06`) maps to a test ID (`T-001`–`T-008`)
- [x] Zero fabricated coverage or accuracy numbers
