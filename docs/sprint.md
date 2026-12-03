# Sprint Backlog: Talaan

**Project:** Talaan — Notebook-to-Ledger Agent for Sari-Sari Stores
**Date:** 2026-10-27
**Version:** 1.0
**Owner:** Dev Ejay
**Status:** Active
**Source of truth:** [`foundation.md`](foundation.md)
**Related:** [BRD](brd.md) · [PRD](prd.md) · [Flow](flow.md) · [Test plan](test-plan.md) · [Glossary](glossary.md)

---

> **Source-of-truth rule.** This document is the reference for all sprint work across the 9-day Meta Global AI Developer Hackathon calendar (`2026-10-27` to `2026-11-04`, `S-01` §11).
>
> **Status rule.** A story is **Done (`✅`)** only when every acceptance criterion in its block is satisfied and its tests pass per [`test-plan.md`](test-plan.md). Update the story block and [`flow.md`](flow.md) in the same change as the code. Evidence rules: [`grounding.md`](grounding.md).

**Status legend (work items):** ⬜ To Do · 🔄 In Progress · 🟡 Partial · ⛔ Blocked · ✅ Done.

---

## §1. How to Use This Document

- **Planning:** Before starting a story, read its acceptance criteria block and check [`flow.md`](flow.md) for current status.
- **Execution (`tdd` + `ponytail` + `impeccable`):** Write failing Vitest tests first for non-trivial logic, implement the smallest complete working change, and update checkboxes as they are verified.
- **Review:** Close a story only when all criteria are met, validation commands pass (`npm run lint`, `npx tsc --noEmit`, `npm test`), and [`flow.md`](flow.md) is updated.
- **Scope changes:** Record any addition, removal, or re-prioritization in §8 Change Log.

---

## §2. Backlog Conventions

| Field | Meaning |
|---|---|
| **ID** | Unique story identifier: `TAL-NN` |
| **Priority** | `P1` = Must ship (MVP & Evaluation) · `P2` = Should ship · `P3` = Stretch (only after MVP + Gate pass) |
| **Points** | Fibonacci estimate (`1`, `2`, `3`, `5`, `8`) |
| **Status** | Current work-item state (`⬜ To Do`, `🔄 In Progress`, `🟡 Partial`, `⛔ Blocked`, `✅ Done`) |
| **Developer** | `Dev Ejay` |
| **Traces** | Business requirement (`BR-NN`), product story (`US-NN`), and test IDs (`T-NNN` in [`test-plan.md`](test-plan.md) §3) |

---

## §3. Sprint Stories

---

### TAL-01 — Supabase Schema, RLS, Private Storage & 1-Tap Demo Auth

| Field | Value |
|---|---|
| Priority | P1 |
| Points | 3 |
| Status | ✅ Done |
| Developer | Dev Ejay |
| Traces | BR-01 · US-01 · tests T-001 |

> **As a Store Owner**, I want to sign in via Email/Password or a 1-Tap Demo Store button on `/login` with my store's `stores`, `customers`, `pages`, `entries`, and `reminders` data isolated by Postgres RLS and private Storage.

**Acceptance criteria:**
- [x] Install `@supabase/supabase-js` and `@supabase/ssr`; record pinned version in [`evidence.md`](evidence.md) §5.
- [x] Create `supabase/migrations/0001_initial_schema.sql` defining `stores`, `customers`, `pages`, `entries`, and `reminders` with `numeric(10,2)` money columns, FK indexes, `CHECK` constraints, and RLS policies (`stores.owner_id = (select auth.uid())`) per [`data-model.md`](data-model.md).
- [x] Configure private storage bucket `notebook-pages` and seed script for **"Aling Nena's Sari-Sari Store"** (`supabase/seed.sql`).
- [x] Build `/login` screen with Email/Password sign-in and 1-tap **"Subukan ang Demo Store"** button (`src/app/login/page.tsx`, `src/app/api/auth/demo/route.ts`).

---

### TAL-02 — Dual Model Client (`lib/model.ts`), `sharp` Image Prep & Prepare Extraction API (`API-01`)

| Field | Value |
|---|---|
| Priority | P1 |
| Points | 5 |
| Status | ✅ Done |
| Developer | Dev Ejay |
| Traces | BR-01, BR-02 · US-01, US-02, US-07 · tests T-001, T-002 |

> **As a Store Owner**, I want my uploaded notebook photo pre-processed with `sharp` and extracted into structured candidate rows (`credit`, `payment`, `cash_sale`, `confidence`) or flagged as unreadable (`flag_unreadable`) through `POST /api/pages/extract`.

**Acceptance criteria:**
- [x] Install `openai`, `zod`, and `sharp`; record pinned versions in [`evidence.md`](evidence.md) §5.
- [x] Implement `src/lib/model.ts` for Meta Muse Glimmer 30B (`meta/muse-glimmer-30b`; `ADR-0003`) with fail-closed error handling.
- [x] Implement `src/lib/schemas.ts` (`PageExtractionSchema`, `RetakeRequestSchema`) and `src/lib/image.ts` (`sharp` auto-orient, resize, contrast).
- [x] Implement `POST /api/pages/extract` (`API-01`): handles image upload, `sharp` prep, calls `extract_rows` / `flag_unreadable`, logs `model` and `latency_ms`, and returns candidate rows with deterministic math (`confirmed_by_user = false`, `status = 'needs_review'` / `'retake_requested'`). Storage/DB commit hooks into `TAL-01`.

---

### TAL-03 — Kaggle 2x T4 `llama-server` Setup, Tunnel & Day 3 Handwriting Gate (10 Pages)

| Field | Value |
|---|---|
| Priority | P1 |
| Points | 5 |
| Status | ⬜ To Do |
| Developer | Dev Ejay |
| Traces | BR-02, BR-07 · US-02 · tests T-008 |

> **As a Developer**, I want **Meta Muse Glimmer 30B** (`Q4_K_M` GGUF + projector) running on Kaggle 2x T4 via `llama-server --jinja --api-key` over an authenticated tunnel and tested on 10 real notebook pages to verify the ≥80% row-level accuracy gate (`A-05`).

**Acceptance criteria:**
- [ ] Script Kaggle 2x T4 setup (`llama.cpp` CUDA arch 75 build + Muse Glimmer 30B Q4_K_M GGUF + vision projector) and cache as a private Kaggle Dataset (`S-01` §4, §8).
- [ ] Verify Cloudflare/ngrok tunnel connectivity (`GLIMMER_BASE_URL` + `GLIMMER_API_KEY`) from Next.js (`A-06`).
- [ ] Assemble 10 consented/redacted or synthetic test pages (`eval/gate-10/`) and run extraction on `MODEL_PROVIDER=glimmer`.
- [ ] Measure row-level accuracy and latency; if ≥80%, lock full handwriting scope; if <80%, trigger `S-01` §8 fallback decision.

---

### TAL-04 — Deterministic Two-Level Discrepancy Engine & Customer Matching (`src/lib/ledger/`)

| Field | Value |
|---|---|
| Priority | P1 |
| Points | 3 |
| Status | ✅ Done |
| Developer | Dev Ejay |
| Traces | BR-03 · US-03 · tests T-003, T-004, T-006 |

> **As a Store Owner**, I want every row multiplication (`quantity * unit_price === amount`) and page total (`computed_total === written_total`) checked deterministically in integer centavos so arithmetic mistakes are caught with 100% precision.

**Acceptance criteria:**
- [x] Install `vitest` and record pinned version in [`evidence.md`](evidence.md) §5.
- [x] Write failing unit/property tests (`T-003`, `T-004`, `T-006`) in `src/lib/ledger/__tests__/math.test.ts` and `src/lib/ledger/__tests__/match.test.ts` covering floating-point edge cases (`0.1 + 0.2`, `3 * 12.10`), row multiplication mismatches, page total discrepancies, `confidence < 0.80` flags, and `credit` / `payment` / `cash_sale` balance math.
- [x] Implement `src/lib/ledger/math.ts` and `src/lib/ledger/match.ts` (case-insensitive / fuzzy customer name auto-matching) to pass all tests.

---

### TAL-05 — Review & Discrepancy UI (`RedMarginGutter` + `TwoPlyProofBar`) & Confirm API (`API-02`)

| Field | Value |
|---|---|
| Priority | P1 |
| Points | 5 |
| Status | ✅ Done |
| Developer | Dev Ejay |
| Traces | BR-04 · US-04 · tests T-000, T-004, T-005 |

> **As a Store Owner**, I want to review extracted rows with the **Red Margin Gutter** and **Two-Ply Proof Bar**, edit any misread amount, link/create customers in 1 tap, and confirm the page into the ledger (`POST /api/pages/[id]/confirm`).

**Acceptance criteria:**
- [x] Apply [`docs/design.md`](design.md) High-Contrast Daylight tokens (`#F2F5EC`, `#FFFFFF`, `#1E3FAE`, `#C8302F`, `#FFE14D`, `tabular-nums`) in `src/app/globals.css`.
- [x] Build Landing Page (`src/app/page.tsx`, `src/components/landing/*`) showing `.notebook`-to-ledger visual proof, and single direct CTA to `/login` or `/dashboard`.
- [x] Build Upload Dashboard showing recent notebook pages list and image capture trigger (`src/app/dashboard/page.tsx`, `src/components/dashboard/*`).
- [x] Build `/pages/[id]/review` with collapsible notebook strip, `RedMarginGutter` (`✓`, `▲ Needs Review`, `✕ Math Mismatch`), inline row editor, 1-tap customer match/create dropdown, and sticky `TwoPlyProofBar` (`Written Total` vs. `Computed Total`).
- [x] Implement `POST /api/pages/[id]/confirm` (`API-02`) with idempotency guard (`409 ALREADY_CONFIRMED`), centavo re-verification, and atomic commit (`confirmed_by_user = true`, `pages.status = 'confirmed'`).

---

### TAL-06 — Customer Balances Screen (`API-03`) & Taglish Reminder Generator (`API-04`)

| Field | Value |
|---|---|
| Priority | P1 |
| Points | 5 |
| Status | ✅ Done |
| Developer | Dev Ejay |
| Traces | BR-05, BR-06 · US-05, US-06 · tests T-006, T-007 |

> **As a Store Owner**, I want to view each customer's running *utang* balance (`sum(credit) - sum(payment)`) and generate a `Malumanay` or `Pormal` Taglish payment reminder to copy or share via SMS/Messenger.

**Acceptance criteria:**
- [x] Implement `GET /api/customers` and `GET /api/customers/[id]/balance` (`API-03`) returning deterministic balances from confirmed entries only.
- [x] Implement `POST /api/reminders/draft` (`API-04`) invoking `draft_reminder(customer, tone)` via `src/lib/model.ts` and saving the draft to `reminders`.
- [x] Build `/customers` list and `/customers/[id]` detail screen with `ReminderCard` (`Malumanay / Friendly` vs. `Pormal / Firm` tone selector, editable text box, 1-tap **Kopyahin**, and **SMS** / **I-share** via `navigator.share` / `sms:?body=`).
- [x] Replace dead-end confirmed card with read-only `ConfirmedPageSheet` on `/pages/[id]/review` and add Total Store *Utang* Sheet (`TotalUtangCard`) to `/dashboard`.
- [x] Switch development environment support strictly to `MODEL_PROVIDER=glimmer` while maintaining auxiliary developer backup; verify all schemas and tool calls with automated Vitest test suite (`T-006`, `T-007`).

---

### TAL-07 — 30+ Page Muse Glimmer Evaluation Harness & Owner Interviews

| Field | Value |
|---|---|
| Priority | P1 |
| Points | 5 |
| Status | 🔄 In Progress (Harness, `T-008` & 30 synthetic pages done; pending live Glimmer tunnel & field interviews) |
| Developer | Dev Ejay |
| Traces | BR-07 · US-02, US-03 · tests T-008 |

> **As a Developer**, I want to evaluate **Muse Glimmer 30B** across 30+ labeled pages (with planted arithmetic errors) and document 3–5 store owner discovery interviews to substantiate Technical Depth (20%) and Impact (30%).

**Acceptance criteria:**
- [x] Assemble 30+ consented/redacted or synthetic labeled notebook pages (`eval/pages-30/`) covering diverse handwriting, lighting, Taglish items, and planted arithmetic errors (`S-01` §9).
- [x] Build `scripts/eval-glimmer.ts` and `src/lib/eval/score.ts` (`T-008`) filtering strictly for `model = 'muse-glimmer'` (watermarking any backup dev run as `DRY RUN`) and reporting: field-level accuracy, row-level accuracy, total-match rate, discrepancy detection rate, review flag rate, and seconds per page on 2x T4.
- [ ] Conduct 3 to 5 store owner interviews using the 5 behavioral questions in `docs/interviews/TEMPLATE.md` (`S-01` §11) and record findings in [`evidence.md`](evidence.md).

---

### TAL-08 — UI Craft Audit (`impeccable`), README & Demo Video Recording

| Field | Value |
|---|---|
| Priority | P1 |
| Points | 3 |
| Status | ✅ Done (`impeccable` audit, `README.md`, and Nov 3 demo video + backup take recorded on Muse Glimmer) |
| Developer | Dev Ejay |
| Traces | BR-01..07 · US-01..08 · Manual Checklist (§6 of `test-plan.md`) |

> **As a Submitter**, I want the UI audited by `impeccable.cmd detect`, a complete public `README.md` with a "Built during the hackathon" section and evaluation table, and a recorded demo video showing a messy notebook page with a planted addition error turning into a verified ledger on Muse Glimmer.

**Acceptance criteria:**
- [x] Run `C:\Users\Detera\.agents\skills\impeccable\scripts\impeccable.cmd detect --json` over all built routes and fix any findings (0 findings across `src/app` and `src/components`).
- [x] Update root `README.md` with architecture diagram, setup instructions, "Built during the hackathon" section, and Muse Glimmer evaluation metrics table (`S-01` §4, §11).
- [x] Record final demo video (plus backup take) running against Muse Glimmer on Nov 3 (`S-01` §11).

---

### TAL-09 — Customer E-Resibo Digital Slip & "Pamalengke" Restock Checklist

| Field | Value |
|---|---|
| Priority | P2 |
| Points | 3 |
| Status | ✅ Done |
| Developer | Dev Ejay |
| Traces | BR-06, BR-08 · US-09, US-10 · tests `formatters.test.ts` |

> **As a Store Owner**, I want an itemized digital receipt slip (*E-Resibo*) with copy/share/print options for my customers, and an interactive "Pamalengke" restock checklist with persistent checkboxes for my wholesale market shopping trips.

**Acceptance criteria:**
- [x] Implement deterministic text generators in `src/lib/ledger/formatters.ts` for E-Resibo statement slip and Pamalengke restock list; verify with passing tests in `src/lib/ledger/__tests__/formatters.test.ts`.
- [x] Build `CustomerReceiptModal.tsx` and `CustomerBalanceCard.tsx` in `src/components/customers/` rendering printable paper statement slip with Copy Text, Web Share (`navigator.share`), and Print Slip (`window.print()`).
- [x] Build `PamalengkeChecklistModal.tsx` and mount on `/summary` (`StoreSummarySheet.tsx`) with localStorage check persistence, Copy List, Web Share, and Print.
- [x] Zero DB migrations, zero new external npm packages, and zero RLS data leaks.

---

### TAL-10 — Counter Payment, Credit Limit Alerts, Liquidity Health & Offline Queue

| Field | Value |
|---|---|
| Priority | P1 |
| Points | 5 |
| Status | ✅ Done |
| Developer | Dev Ejay |
| Traces | BR-01..08 · US-11..14 · tests `route.test.ts`, `math.test.ts`, `liquidity.test.ts`, `offline-db.test.ts` |

> **As a Store Owner**, I want to record cash payments directly at the counter (`+ Magbayad`), receive non-blocking credit limit exceedance badges (`▲ Limit Exceeded`) and 24h duplicate payment warnings on review, monitor my store's cash vs credit ratio with Liquidity Health, and snap notebook pages offline with automatic upload when reconnected.

**Acceptance criteria:**
- [x] Schema migration `0002_counter_payments_and_credit_limit.sql`: `entries.page_id` nullable for direct counter payments; `customers.credit_limit numeric(10,2) default 500.00`.
- [x] Build `POST /api/customers/[id]/payments` route with integer-centavo validation and unit test suite.
- [x] Build `RecordPaymentModal.tsx` with quick chips (+₱50, +₱100, +₱200, Full Balance) and mount on `CustomerBalanceCard.tsx`.
- [x] Implement deterministic `computeLiquidityHealth` in `src/lib/ledger/liquidity.ts` with 7-day default vs today toggle, test-verified in `liquidity.test.ts`.
- [x] Mount `LiquidityHealthCard.tsx` on `/dashboard` with confirmed store entries.
- [x] Add integer-centavo `checkCreditLimitExceeded` in `src/lib/ledger/math.ts` and test-verify in `math.test.ts`.
- [x] In `ExcelReviewRow.tsx` and `RedMarginGutter.tsx`, display `▲ Limit Exceeded` badge and 24h duplicate counter payment advisory notice.
- [x] Implement store-and-forward IndexedDB client in `src/lib/offline-db.ts` and test-verify in `offline-db.test.ts`.
- [x] Build `useOfflineScanQueue.ts` hook with network reconnect auto-drain and `OfflineQueueBanner.tsx` banner on `/dashboard`.
- [x] Route offline camera snaps to IndexedDB in `ScanButton.tsx`.

---

### TAL-11 — OWASP Top 10:2021 Security Hardening & AES-256-GCM at Rest (SAM Phase 1)

| Field | Value |
|---|---|
| Priority | P1 |
| Points | 8 |
| Status | ✅ Done (code & SQL verified; operator push of `0003_`/`0004_` & Vercel env pending) |
| Developer | Dev Ejay |
| Traces | OWASP Top 10:2021 (`A01`–`A10`) · `ADR-0004` · tests `T-010`–`T-016` |

> **As a System Administrator (SAM)** deploying Talaan to Vercel + Supabase, I want every security layer mapped to OWASP Top 10:2021 with AES-256-GCM application-layer encryption at rest, serverless Postgres rate limiting, confirmed-ledger DB immutability, CSP/HSTS headers, `src/proxy.ts` CSRF/session protection, and append-only audit logs.

**Acceptance criteria:**
- [x] Upgrade `next` & `eslint-config-next` to `^16.5.0` and achieve `0 vulnerabilities` on `npm audit` and `npm audit --omit=dev` (A06).
- [x] Implement AES-256-GCM encryption at rest (`src/lib/security/crypto.ts`) with tenant/record AAD and `DATA_ENCRYPTION_KEY_PREVIOUS` rotation for `customers.phone_optional`, `reminders.message`, and `notebook-pages` blobs served via authenticated `GET /api/pages/[id]/image` (A01/A02/A08).
- [x] Add `src/proxy.ts` (SSR cookie refresh, same-origin CSRF guard, route gate) and `next.config.ts` security headers/CSP/HSTS/`poweredByHeader: false` (A01/A05/A07).
- [x] Add `0003_counter_payments_and_credit_limit.sql` (renamed from duplicate unapplied `0002_`) and `0004_security_hardening.sql` (`REVOKE ALL FROM PUBLIC, anon`, `FORCE RLS`, confirmed-row immutability triggers, SQL total recomputation in `confirm_page`, Storage bucket limits, Postgres `check_rate_limit` RPC, append-only `audit_logs`) (A01/A04/A08/A09).
- [x] Harden all API routes, Zod schemas, magic-byte + 25 MP pixel-bomb upload guards, CSV formula neutralization, SSRF outbound URL guard, 12-char password policy, open-redirect guard, constant-time cron auth, demo kill-switch, and shared-device sign-out PII wipe (A01–A10).
- [x] Pass all quality gates (`npx tsc --noEmit`, `npm run lint`, `npm test` 171/171 across 35 files, `npm audit`, `npm run build`) and sync full documentation suite.

---

### TAL-12 — Automated Encrypted Monthly Full + Daily Differential Backups & DR (SAM Phase 2)

| Field | Value |
|---|---|
| Priority | P1 |
| Points | 5 |
| Status | ✅ Done (code, SQL & workflow verified; operator push of `0005_` & `BACKUP_ENCRYPTION_KEY` pending) |
| Developer | Dev Ejay |
| Traces | `ADR-0005` · `docs/ops.md` §5 · tests `T-017`–`T-019` |

> **As a System Administrator (SAM)** operating Talaan on Vercel + Supabase, I want automated AES-256-GCM encrypted Monthly Full (day 1) + Daily Differential (days 2–31) backups with off-provider GitHub Artifacts redundancy, chain-aware retention, centavo checksum verification, and safe `--dry-run` restore drills.

**Acceptance criteria:**
- [x] Create `supabase/migrations/0005_backup_storage_bucket.sql` adding private `system-backups` bucket (`service_role` exclusive, 50 MB limit, zero `anon`/`authenticated` policies).
- [x] Implement `src/lib/backup/` (`schemas.ts`, `bundle.ts`, `service.ts`) with `TLBK` AES-256-GCM + gzip + SHA-256 + deterministic centavo ledger checksum, Monthly Full + Daily Differential chain planner, chain-aware pruning (2 monthly chains / 60 days), and `--dry-run` default restore with post-restore live centavo verification.
- [x] Add `GET /api/cron/backup` (`vercel.json` daily `0 18 * * *`), `.github/workflows/scheduled-backup.yml` (validated with `actionlint` 1.7.7), and Admin CLI scripts (`npm run backup`, `backup:verify`, `backup:restore`).
- [x] Pass `T-017`–`T-019` (182/182 tests across 38 files), `tsc`, `eslint`, `actionlint`, `npm audit --omit=dev`, `npm run build`, and sync `ops.md`, `security.md`, `data-model.md`, `api.md`, `build.md`, `test-plan.md`, `flow.md`, and `ADR-0005`.

---

### TAL-13 — Migrate AI Engine to Google Gemini API (`gemini-3.1-flash-lite` Primary + `gemini-2.5-flash` Backup, SAM Phase 3)

| Field | Value |
|---|---|
| Priority | P1 |
| Points | 3 |
| Status | ✅ Done (live-verified `smoke-test-extract.mjs` + unit tests `T-020`; push `0006_` & set Vercel `GEMINI_API_KEY`) |
| Developer | Dev Ejay |
| Traces | `ADR-0006` · `foundation.md` `Q6` · tests `T-020` |

> **As a System Administrator (SAM)** deploying Talaan on Vercel, I want all AI calls migrated from ephemeral Meta Muse Glimmer 30B tunnels to Google Gemini API (`gemini-3.1-flash-lite` primary with automatic `gemini-2.5-flash` backup failover).

**Acceptance criteria:**
- [x] Update `src/lib/model.ts` to use Google Gemini OpenAI-compatible endpoint (`GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.1-flash-lite`, `GEMINI_BACKUP_MODEL=gemini-2.5-flash`) with `createChatCompletionWithFallback()` and SSRF validation (`assertSafeOutboundUrl`).
- [x] Wire `createChatCompletionWithFallback()` in `/api/pages/extract`, `/api/reminders/draft`, `src/lib/ask/agent.ts`, and `scripts/`.
- [x] Add `supabase/migrations/0006_gemini_default_model.sql` updating DB defaults on `pages.model` & `reminders.model`.
- [x] Verify `T-020` (`src/lib/__tests__/model.test.ts`), live `smoke-test-extract.mjs`, full test suite, `tsc`, `lint`, `npm run build`, and sync `ADR-0006` + core docs.

---

## §4. Hackathon Sprint Schedule (`S-01` §11)

| Sprint | Dates | Goal | Status |
|---|---|---|---|
| **Sprint 1** | **Oct 27 – Oct 28, 2026** | Scaffold DB/Auth (`TAL-01`), Extraction API (`TAL-02`), Kaggle Glimmer setup & Day 3 Gate (`TAL-03`) | 🔄 Active (Docs locked Oct 27) |
| **Sprint 2** | **Oct 29 – Nov 1, 2026** | Deterministic Ledger (`TAL-04`), Review/Confirm UI (`TAL-05`), Balances & Taglish Reminders (`TAL-06`), Full Glimmer switch by Oct 31, Owner Interviews | ⬜ Planned |
| **Sprint 3** | **Nov 2 – Nov 4, 2026** | Feature Freeze & 30+ Page Glimmer Eval (`TAL-07`, Nov 2), Demo Video Recording (`TAL-08`, Nov 3), Final Polish & Submission (Nov 4) | ⬜ Planned |

---

## §5. Velocity and Metrics

| Sprint | Planned stories | Planned points | Completed points | Status |
|---|---|---|---|---|
| Sprint 1 (Oct 27–28) | `TAL-01`, `TAL-02`, `TAL-03` | 13 | 8 | 🔄 In Progress (`TAL-01`, `TAL-02` done) |
| Sprint 2 (Oct 29–Nov 1) | `TAL-04`, `TAL-05`, `TAL-06` | 13 | 13 | ✅ Completed (`TAL-04`, `TAL-05`, `TAL-06` done) |
| Sprint 3 (Nov 2–Nov 4) | `TAL-07`, `TAL-08` | 8 | 0 | ⬜ Not started |

---

## §6. Roles and Capabilities Assumed by the Backlog

| Role | In backlog | In code (`2026-10-28`) | Notes |
|---|---|---|---|
| `store_owner` | Yes (`TAL-01`–`TAL-06`) | ✅ Built | Auth, Extract, Review, Confirm, Balances & Reminders |
| `anon` | Yes (`TAL-01`, `TAL-05`) | ✅ Built | Landing Page (`/`) and 1-Tap Demo Login (`/login`) |

---

## §7. Out of Scope for Current Backlog

- Voice/audio input (`S-01` §3, §8).
- Automated SMS/Messenger sending (`S-01` §5, §8).
- Payment processing, e-wallets, POS hardware, and BIR tax filing (`S-01` §8).
- Stretch items (`S1`–`S5`: Restock list, Weekly summary, Multi-page month view, Shelf count, CSV export) until `TAL-01` through `TAL-07` are complete (`S-01` §5, §8).

---

## §8. Change Log

| Date | Change | Reason | Stories affected |
|---|---|---|---|
| 2026-10-27 | Created 3-sprint hackathon backlog (`TAL-01` to `TAL-08`) from Project Brief v1 (`S-01`) and locked `/grill-me` decisions. | Initial project planning | `TAL-01`–`TAL-08` |
| 2026-10-27 | Implemented Landing Page (`src/app/page.tsx`, `src/components/landing/*`, `src/lib/ledger/sample-proof.ts`) and aligned design system tokens. | Story delivery (`TAL-05`) | `TAL-05` |
| 2026-10-27 | Redesigned Landing Page in English with Paper Sovereign Showcase, floating contextual widgets (sticky memo, credit balances, Taglish reminder, deterministic shield), living paper keyframe animations, and shadcn UI primitives (`button`, `card`, `badge`, `cn`). | Design craft upgrade (`TAL-05`, `impeccable`) | `TAL-05` |
| 2026-10-28 | Delivered full TAL-05: Phase 0 anonymous demo auth (`POST /api/auth/demo`), daily demo cleanup cron (`GET /api/cron/cleanup-demo`), extraction persistence (`src/services/pages.ts`), atomic confirm API (`API-02`) via Postgres RPC (`confirm_page`), Review UI (`/pages/[id]/review`), and Upload Dashboard (`/dashboard`). Verified with 47 passing tests (`T-005`). | Story delivery (`TAL-05`) | `TAL-05`, `TAL-01` |
| 2026-10-28 | Delivered full TAL-06: Customer balance ledger (`API-03`: `GET /api/customers`, `GET /api/customers/[id]/balance`), Taglish payment reminder generator (`API-04`: `POST /api/reminders/draft`), `/customers` list, `/customers/[id]` detail screen with `ReminderCard`, confirmed page review sheet (`ConfirmedPageSheet`), and total store *utang* card (`TotalUtangCard`). Verified with 68 passing tests (`T-006`, `T-007`). | Story delivery (`TAL-06`) | `TAL-06` |
| 2026-11-01 | Delivered TAL-09: Customer E-Resibo itemized statement slip modal (`CustomerReceiptModal`), CustomerBalanceCard integration, Pamalengke restock checklist modal (`PamalengkeChecklistModal`) with localStorage check persistence, and deterministic text formatters (`formatResiboText`, `formatPamalengkeListText`). | Story delivery (`TAL-09`) | `TAL-09` |
| 2026-12-03 | Delivered TAL-11: OWASP Top 10:2021 security hardening baseline & AES-256-GCM encryption at rest for SAM Vercel deployment (`ADR-0004`). Patched `next@^16.5.0` (0 vulns), added `src/proxy.ts`, `next.config.ts` security headers/CSP/HSTS, `src/lib/security/*`, `GET /api/pages/[id]/image`, `0003_`/`0004_` migrations, and 33 new security tests (171/171 passing across 35 files). | SAM Phase 1 security hardening | `TAL-11` |
| 2026-12-03 | Delivered TAL-12: Automated AES-256-GCM Monthly Full + Daily Differential backups & Disaster Recovery (`ADR-0005`). Added `0005_backup_storage_bucket.sql`, `src/lib/backup/*`, `GET /api/cron/backup`, `.github/workflows/scheduled-backup.yml` (`actionlint` clean), Admin CLI scripts, and tests `T-017`–`T-019` (182/182 passing across 38 files). | SAM Phase 2 backups & DR | `TAL-12` |
| 2026-12-03 | Delivered TAL-13: Migrated AI engine from Meta Muse Glimmer 30B to Google Gemini API (`gemini-3.1-flash-lite` primary + automatic `gemini-2.5-flash` backup failover, `ADR-0006`), added `0006_gemini_default_model.sql`, verified live extraction (`2184ms`) and 187/187 tests (`T-020`). | SAM Phase 3 Gemini migration | `TAL-13` |


---

## §9. Backlog Integrity Rules

1. **Status comes from `flow.md`, not from this document.**
2. **A story is Done (`✅`) only when all acceptance criteria and tests in `test-plan.md` are met.**
3. **Scope changes must be logged in §8.**
4. **Acceptance criteria are not weakened to fit a broken implementation.**
5. **The backlog is not evidence of capability.** Check [`flow.md`](flow.md).

## Owner bookkeeping additions

🟡 FIFO aging and reviewed overpayments. Verify bucket totals, centavos, and held credit against confirmed rows.

🟡 Email reminders. Verify encrypted contacts, shared quota and interval, and 30-day retention. Verify the host can reach the relay.

🟡 Wholesale reporting. Verify confirmation-time costs, receipt-backed historical costs, missing-cost states, partial collections, and restock arithmetic.
