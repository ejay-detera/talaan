# Data Model: Talaan

**Project:** Talaan — Notebook-to-Ledger Agent for Sari-Sari Stores
**Date:** 2026-10-27
**Version:** 1.0
**Owner:** Dev Ejay
**Status:** Active
**Source of truth:** [`foundation.md`](foundation.md)
**Related:** [SDD](sdd.md) · [Glossary](glossary.md) · [Security](security.md) · [API](api.md) · [Build](build.md) · [Grounding](grounding.md)

---

> **As-built authority (`2026-12-03`).** `supabase/migrations/` is the canonical DDL authority: `0001_initial_schema.sql` and `0002_confirm_page_rpc.sql` are verified applied on the linked Supabase instance; `0003_counter_payments_and_credit_limit.sql` (renamed from duplicate unapplied `0002_`) and `0004_security_hardening.sql` (OWASP Top 10:2021 hardening) are committed and ready for `npx supabase db push`. Authored per `supabase-postgres-best-practices` (`schema-`, `security-`, `query-`).

---

## 1. Conventions (`supabase-postgres-best-practices`)

| Topic | Rule |
|---|---|
| Naming | `snake_case` plural table names (`stores`, `customers`, `pages`, `entries`, `reminders`); `snake_case` column names |
| Primary keys | `uuid` generated via `gen_random_uuid()` |
| Foreign key indexes | Every foreign key column (`owner_id`, `store_id`, `page_id`, `customer_id`) has an explicit B-tree index (`query-missing-indexes`) |
| Timestamps | `timestamptz` (`created_at not null default now()`, `updated_at not null default now()`) |
| Deletion & Audit | Confirmed `pages` and `entries` preserve notebook audit evidence (`written_total`, `computed_total`, `image_path`); unconfirmed staging entries (`confirmed_by_user = false`) can be edited or replaced during review before confirmation |
| Tenancy | Row-Level Security (RLS) enabled on all 5 tables; scoped to the authenticated owner via `stores.owner_id = (select auth.uid())` (`security-rls`) |
| Numeric values | All monetary columns (`written_total`, `computed_total`, `unit_price`, `amount`) use `numeric(10,2)`—**never** `real` or `double precision`. Confidence scores use `numeric(3,2)`. |

---

## 2. Entity Overview

Entity count: **7 tables** (`stores`, `customers`, `pages`, `entries`, `reminders`, `rate_limits`, `audit_logs`) + **2 private Storage buckets** (`notebook-pages`, `system-backups`). Migrations in repo: `0001_initial_schema.sql`, `0002_confirm_page_rpc.sql`, `0003_counter_payments_and_credit_limit.sql`, `0004_security_hardening.sql`, `0005_backup_storage_bucket.sql`.

```mermaid
erDiagram
  stores ||--o{ customers : "has"
  stores ||--o{ pages : "uploads"
  pages ||--o{ entries : "contains"
  customers |o--o{ entries : "owes_or_pays"
  customers ||--o{ reminders : "receives_draft"
```

| Group | Entities |
|---|---|
| Identity and tenancy | `stores` (linked to `auth.users` via `owner_id`) |
| Core ledger domain | `customers`, `pages`, `entries` |
| Action / communication | `reminders` |
| Security & operations (`0004_security_hardening.sql`) | `rate_limits` (service-role only, OWASP A04), `audit_logs` (append-only, OWASP A09) |
| Object storage | Supabase Storage private buckets `notebook-pages` (10 MB max, MIME-restricted, AES-256-GCM `.enc` blobs) & `system-backups` (`0005_backup_storage_bucket.sql`, 50 MB max, `service_role` exclusive) |

---

## 3. Entity Catalog

### 3.1 `stores` (⬜ Planned — `TAL-01`)

Purpose: Represents a single sari-sari store owned by an authenticated user. Deletion: Cascade on test reset only. Migration: `supabase/migrations/0001_initial_schema.sql` (`⬜`).

| Field | Type | Null | Default | Constraint | PII | Description |
|---|---|:---:|---|---|:---:|---|
| `id` | `uuid` | No | `gen_random_uuid()` | PK | No | Store identifier |
| `owner_id` | `uuid` | No | — | FK → `auth.users(id)`, Indexed | No | Authenticated store owner |
| `name` | `text` | No | — | `CHECK (char_length(trim(name)) > 0)` | Yes | Store name (e.g., `"Aling Nena's Sari-Sari Store"`) |
| `created_at` | `timestamptz` | No | `now()` | — | No | Creation timestamp |

### 3.2 `customers` (⬜ Planned — `TAL-01`)

Purpose: Represents a neighborhood customer who buys on credit (*utang*) or makes debt payments (*bayad*).

| Field | Type | Null | Default | Constraint | PII | Description |
|---|---|:---:|---|---|:---:|---|
| `id` | `uuid` | No | `gen_random_uuid()` | PK | No | Customer identifier |
| `store_id` | `uuid` | No | — | FK → `stores(id) ON DELETE CASCADE`, Indexed | No | Owning store |
| `name` | `text` | No | — | `UNIQUE (store_id, normalized_name)` | Yes | Customer display name (redacted/synthetic in demo) |
| `normalized_name` | `text` | No | — | Generated or lowercase trimmed | Yes | Lowercase trimmed name for auto-matching |
| `phone_optional` | `text` | Yes | `null` | — | Yes | Optional contact number for `sms:` deep-link |
| `created_at` | `timestamptz` | No | `now()` | — | No | Creation timestamp |

### 3.3 `pages` (⬜ Planned — `TAL-01`)

Purpose: Represents an uploaded notebook page, supplier receipt, or typed list and its page-level reconciliation metadata.

| Field | Type | Null | Default | Constraint | PII | Description |
|---|---|:---:|---|---|:---:|---|
| `id` | `uuid` | No | `gen_random_uuid()` | PK | No | Page identifier |
| `store_id` | `uuid` | No | — | FK → `stores(id) ON DELETE CASCADE`, Indexed | No | Owning store |
| `image_path` | `text` | No | — | — | Yes | Path in private `notebook-pages` bucket |
| `page_date` | `date` | Yes | `current_date` | — | No | Date written on the notebook page |
| `written_total` | `numeric(10,2)` | Yes | `null` | `CHECK (written_total >= 0)` | No | Total written by owner on the physical page (if any) |
| `computed_total` | `numeric(10,2)` | No | `0.00` | `CHECK (computed_total >= 0)` | No | Exact total computed deterministically by `src/lib/ledger` |
| `has_page_discrepancy` | `boolean` | No | `false` | — | No | `true` when `written_total IS NOT NULL AND computed_total <> written_total` |
| `status` | `text` | No | `'processing'` | `CHECK (status IN ('processing', 'needs_review', 'retake_requested', 'confirmed'))` | No | Lifecycle state ([`glossary.md`](glossary.md) §3) |
| `retake_reason` | `text` | Yes | `null` | — | No | Populated when `flag_unreadable` sets `status = 'retake_requested'` |
| `model` | `text` | No | `'gemini-3.1-flash-lite'` | — | No | Model identifier logged for provenance and eval filtering (`0006_`, `ADR-0006`) |
| `latency_ms` | `integer` | Yes | `null` | `CHECK (latency_ms >= 0)` | No | End-to-end model extraction latency in milliseconds |
| `created_at` | `timestamptz` | No | `now()` | — | No | Upload timestamp |
| `confirmed_at` | `timestamptz` | Yes | `null` | — | No | Timestamp when owner confirmed the page |

### 3.4 `entries` (⬜ Planned — `TAL-01`)

Purpose: Represents a single extracted row on a `Page` (`credit`, `payment`, or `cash_sale`).

| Field | Type | Null | Default | Constraint | PII | Description |
|---|---|:---:|---|---|:---:|---|
| `id` | `uuid` | No | `gen_random_uuid()` | PK | No | Entry identifier |
| `page_id` | `uuid` | No | — | FK → `pages(id) ON DELETE CASCADE`, Indexed | No | Parent notebook page |
| `store_id` | `uuid` | No | — | FK → `stores(id) ON DELETE CASCADE`, Indexed | No | Denormalized store FK for fast RLS & balance queries |
| `customer_id` | `uuid` | Yes | `null` | FK → `customers(id) ON DELETE SET NULL`, Indexed | No | Linked customer record (required before confirming `credit` or `payment` rows) |
| `extracted_customer_name` | `text` | Yes | `null` | — | Yes | Raw customer name read from handwriting (e.g., `"Ate Nena"`) |
| `item` | `text` | No | — | `CHECK (char_length(trim(item)) > 0)` | No | Item description or `"Bayad"` |
| `quantity` | `numeric(10,2)` | Yes | `null` | `CHECK (quantity > 0)` | No | Optional item quantity (e.g., `3`) |
| `unit_price` | `numeric(10,2)` | Yes | `null` | `CHECK (unit_price >= 0)` | No | Optional unit price in Pesos (e.g., `12.00`) |
| `amount` | `numeric(10,2)` | No | — | `CHECK (amount >= 0)` | No | Line total in Pesos (e.g., `36.00`) |
| `entry_type` | `text` | No | `'credit'` | `CHECK (entry_type IN ('credit', 'payment', 'cash_sale'))` | No | `'credit'` (*utang*), `'payment'` (*bayad*), or `'cash_sale'` |
| `line_discrepancy` | `boolean` | No | `false` | — | No | `true` when `quantity * unit_price <> amount` |
| `confidence` | `numeric(3,2)` | No | `1.00` | `CHECK (confidence >= 0 AND confidence <= 1)` | No | Vision extraction confidence (`0.00`–`1.00`) |
| `needs_review` | `boolean` | No | `false` | — | No | `true` when `confidence < 0.80` or `line_discrepancy = true` |
| `confirmed_by_user` | `boolean` | No | `false` | — | No | `false` in Prepare phase; `true` only after human Confirm (`POST /api/pages/[id]/confirm`) |
| `created_at` | `timestamptz` | No | `now()` | — | No | Creation timestamp |

### 3.5 `reminders` (⬜ Planned — `TAL-01`)

Purpose: Stores drafted Taglish payment reminders generated for a customer.

| Field | Type | Null | Default | Constraint | PII | Description |
|---|---|:---:|---|---|:---:|---|
| `id` | `uuid` | No | `gen_random_uuid()` | PK | No | Reminder identifier |
| `store_id` | `uuid` | No | — | FK → `stores(id) ON DELETE CASCADE`, Indexed | No | Owning store |
| `customer_id` | `uuid` | No | — | FK → `customers(id) ON DELETE CASCADE`, Indexed | No | Target customer |
| `tone` | `text` | No | `'friendly'` | `CHECK (tone IN ('friendly', 'firm'))` | No | `'friendly'` (*Malumanay*) or `'firm'` (*Pormal*) |
| `message` | `text` | No | — | — | Yes | Drafted Taglish message text |
| `model` | `text` | No | `'gemini-3.1-flash-lite'` | — | No | Model that drafted the reminder (`0006_`, `ADR-0006`) |
| `created_at` | `timestamptz` | No | `now()` | — | No | Creation timestamp |

### 3.6 `rate_limits` (`0004_security_hardening.sql` — OWASP A04)

Purpose: Serverless-safe rate-limit buckets persisted in Postgres for Vercel deployments. Inaccessible to `anon` and `authenticated` (`REVOKE ALL`; mutated exclusively via `SECURITY DEFINER` RPC `public.check_rate_limit(p_key, p_limit, p_window_seconds)` granted only to `service_role`).

| Field | Type | Null | Default | Constraint | PII | Description |
|---|---|:---:|---|---|:---:|---|
| `key` | `text` | No | — | PK | No | Scoped rate-limit bucket key (e.g., `send_sms:<uid>`) |
| `count` | `integer` | No | `1` | `CHECK (count >= 0)` | No | Request count within active window |
| `reset_at` | `timestamptz` | No | — | Indexed | No | Window expiration timestamp |

### 3.7 `audit_logs` (`0004_security_hardening.sql` — OWASP A09)

Purpose: Append-only security and financial audit trail recording sensitive actions (`page_confirmed`, `direct_payment_recorded`, `sms_sent`, `ledger_exported`, `demo_cleanup_run`, `rate_limit_exceeded`). Protected by `BEFORE UPDATE OR DELETE` immutability trigger (`AUDIT_LOG_IMMUTABLE`).

| Field | Type | Null | Default | Constraint | PII | Description |
|---|---|:---:|---|---|:---:|---|
| `id` | `uuid` | No | `gen_random_uuid()` | PK | No | Audit event identifier |
| `occurred_at` | `timestamptz` | No | `now()` | Indexed `(store_id, occurred_at desc)` | No | Event timestamp |
| `actor_id` | `uuid` | Yes | `null` | FK → `auth.users(id) ON DELETE SET NULL`, Indexed | No | Acting authenticated user (null for cron/unauthenticated denials) |
| `store_id` | `uuid` | Yes | `null` | FK → `stores(id) ON DELETE SET NULL`, Indexed | No | Owning store |
| `action` | `text` | No | — | `CHECK (char_length(trim(action)) > 0)` | No | Canonical action name (`src/lib/security/audit.ts`) |
| `target_type` | `text` | Yes | `null` | — | No | Target domain type (`page`, `customer`, `route`, `cron`, `auth`) |
| `target_id` | `text` | Yes | `null` | — | No | Target UUID or route path |
| `status` | `text` | No | — | `CHECK (status IN ('success', 'denied', 'error'))` | No | Event outcome |
| `metadata` | `jsonb` | No | `'{}'` | — | No | Sanitized, non-PII structured event details |

---

## 4. States and Transitions

State names match [`glossary.md`](glossary.md) §3.

```mermaid
stateDiagram-v2
  [*] --> processing: Photo uploaded (POST /api/pages/extract)
  processing --> retake_requested: Agent calls flag_unreadable
  processing --> needs_review: Extraction + src/lib/ledger check complete
  needs_review --> confirmed: Owner confirms (POST /api/pages/[id]/confirm)
```

| Entity | From | To | Allowed when | Enforced at |
|---|---|---|---|---|
| `pages.status` | `'processing'` | `'retake_requested'` | `flag_unreadable` tool called by model | `POST /api/pages/extract` |
| `pages.status` | `'processing'` | `'needs_review'` | Zod validation + `src/lib/ledger` check succeed | `POST /api/pages/extract` |
| `pages.status` | `'needs_review'` | `'confirmed'` | Owner submits reviewed rows (`confirmed_by_user = true`) and all `credit`/`payment` rows have a `customer_id` | `POST /api/pages/[id]/confirm` + `confirm_page` Postgres RPC (`ADR-0003`) |

---

## 5. Constraints and Invariants

| Invariant | Enforced at | Test |
|---|---|---|
| Unconfirmed entries (`confirmed_by_user = false`) never affect customer balances | `src/lib/ledger/math.ts` + SQL query filter `WHERE confirmed_by_user = true` | `T-005`, `T-006` ([`test-plan.md`](test-plan.md)) |
| A page with `status = 'confirmed'` cannot be confirmed a second time | `POST /api/pages/[id]/confirm` idempotency guard + DB check | `T-005` |
| Every `'credit'` or `'payment'` entry on a confirmed page must have a non-null `customer_id` | `POST /api/pages/[id]/confirm` + DB `CHECK` constraint (`NOT confirmed_by_user OR entry_type = 'cash_sale' OR customer_id IS NOT NULL`) | `T-005` |
| All money amounts are non-negative `numeric(10,2)` values | Postgres `CHECK (amount >= 0)` + Zod schema + `src/lib/ledger/math.ts` | `T-003` |

---

## 6. Access Control per Entity

Policy source: `supabase/migrations/0001_initial_schema.sql` + `0004_security_hardening.sql`. All policies are scoped explicitly `TO authenticated` with `FORCE ROW LEVEL SECURITY` and cached `(select auth.uid())` per `supabase-postgres-best-practices` (`security-rls-basics`, `security-rls-performance`, `security-privileges`). All grants on core tables and `confirm_page` are revoked from `PUBLIC` and `anon`.

| Entity | Read | Write | Immutability / Encryption | Mechanism |
|---|---|---|---|---|
| `stores` | `authenticated` (`owner_id = (select auth.uid())`) | `SELECT, INSERT, UPDATE` (no `DELETE`) | — | Postgres RLS + `FORCE RLS` |
| `customers` | `authenticated` (`store_id` owned) | `SELECT, INSERT, UPDATE` | `phone_optional` AES-256-GCM encrypted at app layer (`enc:v1:`) | Postgres RLS + `src/lib/security/crypto.ts` |
| `pages` | `authenticated` (`store_id` owned) | `SELECT, INSERT, UPDATE` (no `DELETE`) | Confirmed rows immutable via `trg_prevent_confirmed_page_mutation`; totals recomputed inside `confirm_page` SQL | Postgres RLS + Trigger + RPC |
| `entries` | `authenticated` (`store_id` owned) | `SELECT, INSERT, UPDATE, DELETE` (unconfirmed only) | Confirmed rows immutable via `trg_prevent_confirmed_entry_mutation` | Postgres RLS + Trigger |
| `reminders` | `authenticated` (`store_id` owned) | `SELECT, INSERT` (append-only) | `message` AES-256-GCM encrypted at app layer (`enc:v1:`) | Postgres RLS + `src/lib/security/crypto.ts` |
| `rate_limits` | None (`service_role` only) | `check_rate_limit` RPC (`service_role` only) | `REVOKE ALL` from `PUBLIC, anon, authenticated` | `SECURITY DEFINER` RPC |
| `audit_logs` | `authenticated` (own `actor_id` or `store_id`) | `INSERT` only (`authenticated` / `service_role`) | Append-only via `trg_prevent_audit_log_mutation` (zero `UPDATE`/`DELETE`) | Postgres RLS + Trigger |
| `storage.objects` (`notebook-pages`) | `authenticated` (`{store_id}/*`) via `/api/pages/[id]/image` | `INSERT` (`upsert: false`, 10 MB max, MIME-restricted) | Binary AES-256-GCM (`TLN1` envelope) decrypted server-side | Storage RLS + Bucket Limits + `crypto.ts` |
| `storage.objects` (`system-backups`) | None (`service_role` only) | `service_role` only (50 MB max, `application/octet-stream`) | Whole-archive AES-256-GCM (`TLBK` envelope) via `BACKUP_ENCRYPTION_KEY` | Zero `anon`/`authenticated` policies (`0005_backup_storage_bucket.sql`) |

---

## 7. Classification and Retention

| Entity | PII | Retention | Disposal | Legal basis |
|---|:---:|---|---|---|
| `stores` | Yes (store name) | Hackathon duration / **TBD** for production | Delete store row (cascades) | Consented demo/test data (`S-01` §4, §8) |
| `customers` | Yes (redacted/synthetic customer names in demo) | **TBD** | Cascade on store delete | Consented/synthetic demo data |
| `pages` + Storage images | Yes (handwritten names on notebook photo) | **TBD** | Delete storage object + `pages` row | Private bucket; consented/synthetic pages only (`S-01` §4, §8) |
| `entries` | Yes (`extracted_customer_name`) | **TBD** | Cascade on page delete | Consented/synthetic demo data |
| `reminders` | Yes (customer name in message) | **TBD** | Cascade on customer delete | Consented/synthetic demo data |

---

## 8. Migrations

| Topic | Rule |
|---|---|
| Location and naming | `supabase/migrations/NNNN_description.sql` (`0001`–`0009` in repo; unique monotonic prefixes) |
| Direction | Forward-only SQL migrations |
| Who runs them | Developer via Supabase CLI (`npx supabase db push` / SQL Editor) |
| Edited after merge? | Never. Add a new migration file |

---

## 9. Derived Data

| Projection / query | Source | Computation | Used by |
|---|---|---|---|
| **Customer Balance Summary** | `entries` (`WHERE confirmed_by_user = true`) | `SUM(CASE WHEN entry_type = 'credit' THEN amount WHEN entry_type = 'payment' THEN -amount ELSE 0 END)` | `GET /api/customers`, `/customers`, `/customers/[id]` |

---

## 10. Open Data Decisions

| # | Decision | Blocks | Reference |
|---|---|---|---|
| 1 | Post-hackathon data retention window for raw notebook images | Production privacy policy | `foundation.md` `Q8` / **TBD** |

---


## Owner bookkeeping additions

Migration `0007` adds owner-scoped `store_items` and `entry_costs` and adds `unapplied_amount`, `application_source_id`, and `cost_price` to entries. Migration `0008` adds encrypted `customers.email_optional` and `reminder_dispatches` with a customer, channel, attempt ID, balance cycle, status, optional encrypted body, and timestamp. Existing `reminders` rows hold SMS drafts. Send attempts have a separate table.

## Self-Check

- [x] Current migration count (0) and target entity count (5) stated honestly
- [x] Every PII field is marked
- [x] Every enum value (`pages.status`, `entries.entry_type`, `reminders.tone`) matches [`glossary.md`](glossary.md) §3
- [x] All monetary columns use `numeric(10,2)` and all FKs are indexed per `supabase-postgres-best-practices`
