# ADR-0006: Migrate AI Engine to Google Gemini API (`gemini-3.1-flash-lite` Primary + `gemini-2.5-flash` Backup)

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2026-12-03 |
| Deciders | Dev Ejay |
| Answers | SAM Phase 3 AI Migration |
| Supersedes | [`ADR-0003` (b)](ADR-0003-retire-gemini-pure-muse-glimmer.md) (Pure Meta Muse Glimmer 30B Execution) |
| Affects | `foundation.md`, `sad.md`, `sdd.md`, `modules/ai-component.md`, `api.md`, `build.md`, `ops.md`, `security.md`, `evidence.md`, `flow.md`, `test-plan.md`, `sprint.md`, `src/lib/model.ts` |

## Context

Talaan previously locked on **Meta Muse Glimmer 30B** (`ADR-0003`) for the Meta Global AI Developer Hackathon (Oct 26 – Nov 4, 2026), relying on ephemeral Kaggle 2x T4 notebooks or NVIDIA NIM endpoints. For **System Administration Management (SAM)** deployment on **Vercel**, ephemeral Kaggle tunnels introduce unacceptable availability risk and serverless timeout fragility (`ops.md` `RB-01`/`RB-02`).

Live probing against the configured `GEMINI_API_KEY` (`2026-12-03`) verified:
- `gemini-3.1-flash-lite` and `gemini-2.5-flash` both respond reliably on Google's OpenAI-compatible endpoint (`https://generativelanguage.googleapis.com/v1beta/openai/`) with full multimodal vision and 2-turn function/tool calling support.
- `gemini-3.1-pro-preview` returned `429` (`limit: 0` on Free Tier) and `gemini-2.5-pro` returned `404` ("no longer available to new users").

## Decision Drivers

- **Vercel Production Reliability:** Eliminate ephemeral Kaggle tunnel dependency (`RB-01`/`RB-02`) for deployed SAM operations.
- **Automatic Model Failover:** Provide a tested **3.1 primary + 2.5 backup** model pair so transient 429/503 errors on the primary model automatically fail over without interrupting store owners.
- **Code Economy (`ponytail`):** Keep the existing `openai` SDK (`src/lib/model.ts`) via Google's OpenAI-compatible endpoint — zero new SDK dependencies, zero schema rewrites.
- **Financial & Security Invariants Preserved:** Zero LLM arithmetic (`src/lib/ledger/`), strict Zod validation (`src/lib/schemas.ts`), Deterministic Hallucination Guard (`src/lib/ask/guard.ts`), and SSRF validation (`assertSafeOutboundUrl`) remain unchanged.

## Options Considered

| Option | Pros | Cons / Why Rejected |
|---|---|---|
| **Google Gemini API via OpenAI-compatible endpoint (`gemini-3.1-flash-lite` primary + `gemini-2.5-flash` backup)** | Works with existing `openai` SDK, live-verified tool calling & 2-turn synthesis, automatic primary→backup failover, SSRF-validated HTTPS URL | Cloud inference (mitigated by Two-Phase Split + synthetic/consented SAM data) — **Chosen** |
| Install `@google/genai` SDK | Native Google SDK | Duplicates client abstraction and requires rewriting `EXTRACTION_TOOLS`, `REMINDER_TOOLS`, and `ASK_TOOLS` (`Rejected — ponytail`) |
| `gemini-3.1-pro-preview` / `gemini-2.5-pro` | Higher reasoning tier | Live probe `2026-12-03` returned `429 limit: 0` and `404` (`Rejected`) |

## Decision

Supersede `ADR-0003` (b) (`ADR-0003-retire-gemini-pure-muse-glimmer.md`) and standardize `src/lib/model.ts` on **Google Gemini API**:
- **Primary Model (`GEMINI_MODEL`):** `gemini-3.1-flash-lite`
- **Backup Model (`GEMINI_BACKUP_MODEL`):** `gemini-2.5-flash`
- **Endpoint (`GEMINI_BASE_URL`):** `https://generativelanguage.googleapis.com/v1beta/openai/` (SSRF-validated via `assertSafeOutboundUrl`)
- **Failover helper:** `createChatCompletionWithFallback()` automatically retries with `GEMINI_BACKUP_MODEL` on primary errors (except user `AbortSignal`) and persists the exact model used in `pages.model` and `reminders.model` (`0006_gemini_default_model.sql`).

## Consequences

- **Positive:** Fast, always-on Vercel serverless inference with automatic 3.1 → 2.5 failover, zero Kaggle tunnel setup, and full model provenance logging.
- **Negative / trade-off:** Requires `GEMINI_API_KEY` in `.env` and Vercel Environment Variables; open-weights local GPU execution is retired for SAM deployment.
