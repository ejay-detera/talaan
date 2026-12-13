# Operations Runbook: Talaan

**Project:** Talaan — Notebook-to-Ledger Agent for Sari-Sari Stores
**Date:** 2026-10-27
**Version:** 1.0
**Owner:** Dev Ejay
**Status:** Active
**Source of truth:** [`foundation.md`](foundation.md)
**Related:** [SAD](sad.md) · [Build](build.md) · [Security](security.md) · [Test plan](test-plan.md) · [Grounding](grounding.md)

---

> **Reality rule.** This document records which operations actually exist as of `2026-12-03`. Talaan is an academic SAM system / prototype (`Build` stage); there is **no dedicated SRE / 24/7 on-call rotation**.
>
> **Scope split.** [`build.md`](build.md) holds local setup, commands, and Gemini verification steps. This file holds environment definitions, Gemini failover / backup / security runbooks (`RB-01`–`RB-08`), and incident procedures.

---

## 1. Environments

| Environment | Exists? | Purpose | Location (no secrets) | Data | Deploy method | Owner |
|---|:---:|---|---|---|---|---|
| **Local Dev (`next dev`)** | ✅ | Primary development, evaluation harness, and demo recording (`S-01` §4) | Developer machine (`http://localhost:3000`) | Consented / synthetic test pages | `npm run dev` | Dev Ejay |
| **Google Gemini API (`3.1` + `2.5`)** | ✅ Live Verified (`ADR-0006`) | Primary `gemini-3.1-flash-lite` + automatic backup `gemini-2.5-flash` for vision extraction, reminders, and Ask Talaan | `https://generativelanguage.googleapis.com/v1beta/openai/` (`GEMINI_BASE_URL`) | Stateless inference only | Google AI Studio / Vercel env (`GEMINI_API_KEY`) | Dev Ejay |
| **Supabase Cloud Project (Non-Prod)** | ⬜ Planned (`TAL-01`) | Postgres tables, Auth, RLS, and private Storage bucket for hackathon build | Hosted Supabase project | Consented / synthetic demo data only | `npx supabase db push` | Dev Ejay |
| **Vercel Preview (`staging` branch)** | 🟡 Configured in Git (`ci.yml`) | Hosted staging preview (`staging` branch); auto-deployed via Vercel Git integration after `ci` check passes (`docs/git-workflow.md`) | Vercel preview URL | Consented / synthetic demo data only | Vercel Git integration (`staging` push) | Dev Ejay |
| **Production (`main` branch)** | 🟡 Protected (`main`) | Release branch protected (`ci` + PR required); deploys to Vercel Production only after manual `npm run ship:promote` + PR merge | Vercel production URL | — | Vercel Git integration (`main` push) | Dev Ejay |

Never call the Supabase demo project or Vercel preview "live" or "in production" unless formally promoted for SAM course submission (`AGENTS.md` §7).

---

## 2. Deployment (Hackathon Demo & Preview)

| Item | Value |
|---|---|
| Pipeline | GitHub Actions CI ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)) + Vercel Git integration (`docs/git-workflow.md`) |
| Approval | Auto-squash to `staging` after `ci` passes; explicit owner approval via `npm run ship:promote` + manual PR merge for `main` |
| Pre-deploy / Pre-demo check | `npm run lint && npx tsc --noEmit && npm test` ([`test-plan.md`](test-plan.md) §5) |
| Migration order | Run `npx supabase db push` before starting app against new schema |
| Demo / SAM deploy setup (`ADR-0006`) | 1. Push migrations `0001`–`0006` (`npx supabase db push`) 2. Set `GEMINI_API_KEY`, `DATA_ENCRYPTION_KEY`, `BACKUP_ENCRYPTION_KEY`, `CRON_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` in `.env` / Vercel 3. Run `npm run dev` or deploy to Vercel |
| Post-start smoke check | Run `npx tsx --env-file=.env scripts/smoke-test-extract.mjs` (verifies `gemini-3.1-flash-lite`) |

---

## 3. Rollback

| Layer | Method | Tested | Data impact |
|---|---|:---:|---|
| Application code | `git revert` or checkout previous commit | Unproven (`N`) | None |
| Database migration | Re-seed non-production demo database (`npm run seed`) | Unproven (`N`) | Resets demo store to clean state |
| Model provider config | Override `GEMINI_MODEL` / `GEMINI_BACKUP_MODEL` in Vercel or `.env` and redeploy/restart | Verified (`model.test.ts` + live failover) | None |

---

## 4. Monitoring and Alerting

**Current state:** Structured console logging, `audit_logs`, and per-page `model` + `latency_ms` logging in the `pages` Postgres table (`ADR-0006`).

| Signal | Source | Threshold | Alert to | Status |
|---|---|---|---|---|
| Page extraction latency (`latency_ms`) | `pages.latency_ms` column in Postgres | Measured per request | Manual inspection / Eval script | ✅ (`TAL-13`) |
| Gemini Primary + Backup API health | `npx tsx --env-file=.env scripts/smoke-test-extract.mjs` | HTTP `200` + valid `extract_rows` | Manual check / CI | ✅ (`ADR-0006`) |
| Automated production alerting | None | **TBD** | — | ⬜ |

---

## 5. Backup and Recovery (`ADR-0005` — SAM Phase 2)

| Data store | Method | Frequency | Retention | Verification | RPO | RTO |
|---|---|---|---|---|---|---|
| **Postgres (`stores`, `customers`, `pages`, `entries`, `reminders`, `audit_logs`) + Storage (`notebook-pages/*.enc`)** | **Monthly Full + Daily Differential** AES-256-GCM (`TLBK`) encrypted archives via `GET /api/cron/backup` (`system-backups` bucket), `.github/workflows/scheduled-backup.yml` (off-provider Artifacts), and CLI `npm run backup` | Full: **1st of month** (`02:00 AM PHT`); Differential: **Daily days 2–31** (`02:00 AM PHT`) + On-demand | **Chain-aware 60 days** (latest 2 monthly chains protected; never orphans Differentials) | Automated self-verify after every snapshot + `npm run backup:verify` + `--dry-run` restore check (`T-017`, `T-018`) | **≤ 24h** scheduled / **0m** manual | **≤ 15 min** (`npm run backup:restore -- --confirm-restore`) |
| Evaluation dataset (`eval/`) & SQL migrations (`supabase/migrations/`) | Committed in Git repo | Every commit | Permanent | Git history | Git commit | Minutes |
| Supabase demo database | Re-runnable seed script (`npm run seed`) | On demand | Local/dev only | Manual | — | ~2 min re-seed |

---

## 6. Configuration and Secrets Operations

- All secrets (`GEMINI_API_KEY`, `DATA_ENCRYPTION_KEY`, `BACKUP_ENCRYPTION_KEY`, `CRON_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `SMS_API_KEY`, `ADMIN_EMAILS`, `ADMIN_SEED_PASSWORD`) live in git-ignored `.env` / `.env.local` and Vercel / GitHub encrypted Secrets ([`security.md`](security.md) §6).
- `GEMINI_BASE_URL` defaults to `https://generativelanguage.googleapis.com/v1beta/openai/` and is validated against `assertSafeOutboundUrl()` in `src/lib/model.ts`.

---

## 7. Incident Response (Hackathon Build & Demo Risks)

| Severity | Definition | Response target | Owner |
|---|---|---|---|
| **SEV-1** | Accidental commit of secret key or unredacted real customer PII; or both primary and backup Gemini models failing simultaneously | Immediate | Dev Ejay |
| **SEV-2** | Primary model (`gemini-3.1-flash-lite`) fails over to backup (`gemini-2.5-flash`) repeatedly | < 15 minutes | Dev Ejay |
| **SEV-3** | Inference latency spikes on large notebook image | Client resize + retry (`src/lib/image.ts`) | Dev Ejay |

---

## 8. Runbook Entries and Incident Log

| ID | Symptom | Verified cause | Diagnosis | Fix | Escalate to |
|---|---|---|---|---|---|
| **RB-01** | `POST /api/pages/extract` or `/api/ask` returns `503` ("The Model is currently unavailable, please try again later.") | Both primary (`gemini-3.1-flash-lite`) and backup (`gemini-2.5-flash`) failed, or `GEMINI_API_KEY` missing | Check `GEMINI_API_KEY` presence and run `npx tsx --env-file=.env scripts/smoke-test-extract.mjs` | 1. Verify Google AI Studio billing/quota & API key validity 2. Override `GEMINI_MODEL` / `GEMINI_BACKUP_MODEL` if a model slug was deprecated 3. Inspect server error log for upstream status (`429`/`404`/`5xx`) | Dev Ejay |
| **RB-02** | Hosted Vercel route approaches execution limit on vision extraction | Large unresized image or upstream latency | Check `pages.latency_ms` and model timeout (`30000ms` default) | 1. Ensure `sharp` pre-crops/resizes image (`src/lib/image.ts`) 2. Rely on automatic failover to `gemini-2.5-flash` if primary stalls | Dev Ejay |
| **RB-03** | Tool-call JSON parsing fails on Gemini extraction | Format drift or prompt mismatch | Inspect Zod `VALIDATION_ERROR` details | Ensure tool call format aligns with `extract_rows` schema and adjust `src/lib/prompts/` | Dev Ejay |

| **RB-04** | Suspected secret leak (`DATA_ENCRYPTION_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `SMS_API_KEY`, or exposed `supabase/.temp/` metadata) | Committed file, leaked log, or unauthorized usage in `audit_logs` | Inspect `public.audit_logs` and Vercel/Supabase access logs | 1. Immediately rotate the compromised credential in Supabase/Vercel/provider dashboard 2. For `DATA_ENCRYPTION_KEY`, move old key to `DATA_ENCRYPTION_KEY_PREVIOUS`, set new 32-byte key in `DATA_ENCRYPTION_KEY`, re-encrypt stored records, then remove `_PREVIOUS` 3. Redeploy Vercel to invalidate old environment | Dev Ejay |
| **RB-05** | Elevated `429 RATE_LIMITED` or `403 ORIGIN_MISMATCH` spikes on Vercel | Credential stuffing, SMS credit abuse, or cross-origin CSRF attempt | Query `public.audit_logs WHERE action = 'rate_limit_exceeded' ORDER BY occurred_at DESC` and Vercel Edge logs | 1. Verify `ENABLE_DEMO_AUTH=false` in Vercel env 2. Tighten bucket thresholds in `src/lib/security/rate-limit.ts` if needed 3. Revoke abused Supabase user session via Supabase Auth dashboard | Dev Ejay |
| **RB-06** | Disaster Recovery / Full DB or Storage restore needed | Accidental deletion, schema corruption, or Supabase project recovery | Identify latest Monthly Full + latest Daily Differential in `system-backups` or GitHub Actions Artifacts | 1. Ensure `BACKUP_ENCRYPTION_KEY`, `DATA_ENCRYPTION_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are restored from offline custody 2. Push `supabase/migrations/` (`0001`–`0006`) to target project 3. Verify dry-run: `npm run backup:restore -- --full <full.talaan.enc> [--diff <diff.talaan.enc>]` 4. Execute live restore: re-run with `--confirm-restore` and confirm post-restore `net_utang_centavos` checksum matches | Dev Ejay |
| **RB-07** | Backup self-verification or `verify-backup` drill fails / `BACKUP_ENCRYPTION_KEY` rotation | Corrupted archive, tampered bytes, or key rotation | Run `npm run backup:verify -- <file>` and inspect `audit_logs` (`backup_failed`) | 1. If rotating key: move old key to `BACKUP_ENCRYPTION_KEY_PREVIOUS`, set new 32-byte key in `BACKUP_ENCRYPTION_KEY`, run a fresh `--type=full` backup 2. Confirm new Full archive verifies cleanly before retiring `_PREVIOUS` | Dev Ejay |

| Date | Incident | Severity | Root cause | Actions | Status |
|---|---|---|---|---|---|
| — | None recorded | — | — | — | — |

---

## 9. Production-Readiness Checklist

Each row remains ⬜ because Talaan is in hackathon `Build` stage:

| Capability | Status | Evidence |
|---|:---:|---|
| Monitoring and alerting | ⬜ | — |
| Tested backup restore | ✅ (Automated `--dry-run` & centavo checksum verification in `T-017`–`T-019`; live Supabase restore drill `RB-06` after pushing `0005_`) | `src/lib/backup/__tests__/service.test.ts`, `scripts/verify-backup.ts` |
| Tested rollback | ⬜ | — |
| Incident ownership assigned | ✅ | Dev Ejay (§7) |
| Security reviews done ([`security.md`](security.md) §9) | ✅ | OWASP Top 10:2021 Threat Model v2.0 + `ADR-0004` + `npm audit` = 0 vulnerabilities (`2026-12-03`) |
| API Rate Limiting & Abuse Defense (OWASP A04) | ✅ | Serverless Postgres rate limiter (`public.check_rate_limit` + `src/lib/security/rate-limit.ts`, `T-012`); requires pushing `0004_security_hardening.sql` |
| Data-at-Rest Encryption (OWASP A02) | ✅ | AES-256-GCM (`src/lib/security/crypto.ts`, `T-016`) on `customers.phone_optional`, `reminders.message`, and `notebook-pages` blobs (`GET /api/pages/[id]/image`); requires `DATA_ENCRYPTION_KEY` on Vercel |
| HTTP Security Headers, CSP & Proxy CSRF (OWASP A01/A05) | ✅ | `next.config.ts` headers + `src/proxy.ts` (`T-013`) |
| Append-Only Security Audit Logging (OWASP A09) | ✅ | `public.audit_logs` (`0004_security_hardening.sql`) + `src/lib/security/audit.ts` |
| Gemini 3.1 + 2.5 failover configured (`ADR-0006` / `TAL-13`) | ✅ (live `smoke-test-extract.mjs` verified + unit tests `T-020`; full 30+ page batch eval ready via `npm run eval`) | `src/lib/model.ts`, `src/lib/__tests__/model.test.ts` |
| Legal and privacy review done | ⬜ | — |
| Release check (`npm run lint && npx tsc --noEmit && npm test && npm audit --omit=dev && npm run build`) | ✅ (verified in `docs/build.md` & `docs/test-plan.md`) | — |

---


## Owner bookkeeping additions

Deploy the additive migrations before application code. The scheduled backup job expires reminder content. New archives retain send metadata, unapplied payment records, catalog, and receipt-backed costs. A legacy archive restore filters reminder drafts by age. If Gmail is the configured app mailbox, verify the rewritten From and the owner Reply-To in the hosted preview.

## Self-Check

- [x] Non-existent production operations are stated honestly as non-existent
- [x] Gemini API primary + automatic backup failover and timeout/quota risks have concrete runbooks (`RB-01` to `RB-03`)
- [x] Zero secret values appear in this document
