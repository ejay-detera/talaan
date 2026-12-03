# Module: AI Component

**Activated in** [`foundation.md`](../foundation.md) §0 (Active Modules). Talaan invokes multimodal LLM inference for handwritten notebook extraction (`extract_rows`), unreadable-page detection (`flag_unreadable`), Taglish reminder drafting (`draft_reminder`), conversational ledger queries (`POST /api/ask`), and stretch restock suggestions.

**Source of truth:** [`foundation.md`](../foundation.md) · **Grounding:** [`grounding.md`](../grounding.md)

This module governs AI **inside the product** (`src/lib/model.ts` and `src/lib/prompts/`). Rules for AI **agents building the product** are in [`grounding.md`](../grounding.md) and `AGENTS.md`.

---

> **SAM Phase 3 Active Engine (`ADR-0006`):** Talaan runs on **Google Gemini API** via its OpenAI-compatible endpoint (`https://generativelanguage.googleapis.com/v1beta/openai/`) with **`gemini-3.1-flash-lite`** as primary and **`gemini-2.5-flash`** as automatic backup. Supersedes `ADR-0003` (b).

## 1. Inventory

| Component | Model / provider | Pinned config | Purpose | Input data | Output used for | Status |
|---|---|---|---|---|---|---|
| **Primary Vision & Tool Agent** | **Google Gemini 3.1 Flash Lite** (`gemini-3.1-flash-lite`) | `GEMINI_MODEL` (`ADR-0006`) | `extract_rows`, `flag_unreadable`, `draft_reminder`, `ASK_TOOLS` | Pre-processed notebook/receipt image (`sharp`) or confirmed ledger query | Staged ledger rows (`needs_review`), Taglish drafts, Ask synthesis | ✅ Live-verified (`2026-12-03`, `2184ms`) |
| **Automatic Backup Model** | **Google Gemini 2.5 Flash** (`gemini-2.5-flash`) | `GEMINI_BACKUP_MODEL` (`ADR-0006`) | Automatic failover on primary 429/5xx/unavailable errors | Same as primary (`createChatCompletionWithFallback`) | Same as primary; exact model used persisted to DB | ✅ Live-verified (`2026-12-03`, `782ms`) |

### Unified Client & Failover Rule (`src/lib/model.ts`)
- Every model call goes through `src/lib/model.ts` (`createChatCompletionWithFallback` / `getModelClient`) using the `openai` npm package pointing to `GEMINI_BASE_URL` (SSRF-validated via `assertSafeOutboundUrl`) and `GEMINI_API_KEY`.
- Primary defaults to `gemini-3.1-flash-lite` and automatically retries once on `gemini-2.5-flash` if primary throws (except when aborted by `AbortSignal`).
- Every extraction and reminder persists the exact responding model name (`pages.model`, `reminders.model`) and extraction latency (`pages.latency_ms`).
- If `GEMINI_API_KEY` is missing or `GEMINI_BASE_URL` fails SSRF validation, the client fails closed with `"The Model is currently unavailable, please try again later."`

---

## 2. Rules

1. **Human in the loop before any ledger write.** The model never writes directly to confirmed customer balances. `POST /api/pages/extract` stages unconfirmed rows (`confirmed_by_user = false`, `pages.status = 'needs_review'`). Only explicit human confirmation (`POST /api/pages/[id]/confirm`) transitions rows to `confirmed_by_user = true`.
2. **Zero LLM arithmetic.** All multiplication, addition, discrepancy detection (`find_discrepancies`), and balance computation happen deterministically in TypeScript (`src/lib/ledger/`) and Postgres SQL.
3. **Validate output with Zod.** Parse every tool-call argument and JSON response against `src/lib/schemas.ts` (`PageExtractionSchema`, `RetakeRequestSchema`, `ReminderDraftSchema`).
4. **Deterministic Hallucination Guard (`src/lib/ask/guard.ts`).** Enforced on Ask tool synthesis, Ask direct no-tool replies, and `POST /api/reminders/draft` (+ 160-char clamp).
5. **Flag uncertainty instead of guessing.** Rows with `confidence < 0.80` or math errors automatically set `needs_review = true`; illegible pages invoke `flag_unreadable`.
6. **Treat handwritten and user text as untrusted.** Prompt injection in notebook photos cannot execute DB writes due to the Two-Phase Split + Zod validation ([`security.md`](../security.md) §4 `T-03`).
7. **Consent/synthetic data boundary.** SAM/demo datasets use only consented, redacted, or synthetic notebook pages (`S-01` §4, §8).

---

## 3. Failure Modes

| Failure | Detection | Fallback | Owner |
|---|---|---|---|
| **Primary model (`gemini-3.1-flash-lite`) returns 429/503** | Exception in `createChatCompletionWithFallback()` | Automatic single retry on `gemini-2.5-flash`; logs `gemini-2.5-flash` in `pages.model` | Dev Ejay |
| **Both Gemini models fail on reminders or Ask** | Catch in `/api/reminders/draft` or `runAskAgent()` | Calibrated deterministic Taglish template or `generateFallbackAnswer()` | Dev Ejay |
| **Illegible handwriting / blurry photo** | `flag_unreadable` tool call or low row confidence (`< 0.80`) | Set `pages.status = 'retake_requested'` and prompt owner with retake instructions | Dev Ejay |
| **Malformed JSON / schema validation error** | Zod schema validation (`src/lib/schemas.ts`) fails | Return sanitized `VALIDATION_ERROR` / `EXTRACTION_FAILED` | Dev Ejay |

---


## Owner bookkeeping additions

SMS drafts receive verified FIFO open lots and age subtotals. The amount guard uses the derived amounts. Email statement rendering uses deterministic code.

## Self-Check

- [x] Primary (`gemini-3.1-flash-lite`) and Backup (`gemini-2.5-flash`) models live-verified on `2026-12-03`
- [x] High-impact outputs have both a deterministic math check (`src/lib/ledger`) and a human confirmation gate
- [x] SSRF outbound validation and fail-closed missing-key handling active in `src/lib/model.ts`
