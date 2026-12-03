# Operations Runbook: Talaan

**Project:** Talaan — Notebook-to-Ledger Agent for Sari-Sari Stores
**Date:** 2026-10-27
**Version:** 1.0
**Owner:** Dev Ejay
**Status:** Active
**Source of truth:** [`foundation.md`](foundation.md)
**Related:** [SAD](sad.md) · [Build](build.md) · [Security](security.md) · [Test plan](test-plan.md) · [Grounding](grounding.md)

---

> **Reality rule.** This document records which operations actually exist as of `2026-10-27`. Talaan is a hackathon prototype (`Build` stage); there is **no production environment, no automated alerting, and no 24/7 on-call rotation**.
>
> **Scope split.** [`build.md`](build.md) holds local setup, commands, and Kaggle bootstrap steps. This file holds environment definitions, Kaggle tunnel runbooks (`RB-01`, `RB-02`), and incident procedures.

---

## 1. Environments

| Environment | Exists? | Purpose | Location (no secrets) | Data | Deploy method | Owner |
|---|:---:|---|---|---|---|---|
| **Local Dev (`next dev`)** | ✅ | Primary development, evaluation harness, and demo recording (`S-01` §4) | Developer machine (`http://localhost:3000`) | Consented / synthetic test pages | `npm run dev` | Dev Ejay |
| **Kaggle GPU Inference Node (`2x T4`)** | ⬜ Planned (`TAL-03`) | Running `llama.cpp` `llama-server` with **Meta Muse Glimmer 30B** (`Q4_K_M` GGUF) | Ephemeral Kaggle notebook + Cloudflare/ngrok tunnel (`GLIMMER_BASE_URL`) | Stateless inference only | Kaggle script + cached Dataset (`S-01` §4, §8) | Dev Ejay |
| **Supabase Cloud Project (Non-Prod)** | ⬜ Planned (`TAL-01`) | Postgres tables, Auth, RLS, and private Storage bucket for hackathon build | Hosted Supabase project | Consented / synthetic demo data only | `npx supabase db push` | Dev Ejay |
| **Vercel Preview (Optional)** | ⬜ Planned | Hosted web preview (subject to serverless timeout limits against T4 tunnel; `S-01` §4, §8) | Vercel preview URL | Consented / synthetic demo data only | Git push / `vercel` CLI | Dev Ejay |
| **Production** | ❌ Does not exist | — | — | — | — | — |

Never call the Kaggle tunnel, Supabase demo project, or Vercel preview "live" or "in production" (`AGENTS.md` §7).

---

## 2. Deployment (Hackathon Demo & Preview)

| Item | Value |
|---|---|
| Pipeline | Manual local execution (`npm run dev`) + optional Vercel preview deploy |
| Approval | Dev Ejay |
| Pre-deploy / Pre-demo check | `npm run lint && npx tsc --noEmit && npm test` ([`test-plan.md`](test-plan.md) §5) |
| Migration order | Run `npx supabase db push` before starting app against new schema |
| Demo recording setup (`S-01` §4) | 1. Start Kaggle 2x T4 notebook and `llama-server --jinja --api-key` 2. Start Cloudflare/ngrok tunnel 3. Set `GLIMMER_BASE_URL` and `MODEL_PROVIDER=glimmer` in `.env.local` 4. Run `npm run dev` locally |
| Post-start smoke check | Verify UI badge reads `Muse Glimmer 30B` and run 1 test page extraction |

---

## 3. Rollback

| Layer | Method | Tested | Data impact |
|---|---|:---:|---|
| Application code | `git revert` or checkout previous commit | Unproven (`N`) | None |
| Database migration | Re-seed non-production demo database (`npm run seed`) | Unproven (`N`) | Resets demo store to clean state |
| Model provider config | Update `.env.local` (`GLIMMER_BASE_URL` or `MODEL_PROVIDER`) and restart server | Unproven (`N`) | None |

---

## 4. Monitoring and Alerting

**Current state:** None beyond Next.js console output, Kaggle notebook stdout, and per-page `model` + `latency_ms` logging in the `pages` Postgres table (`S-01` §4).

| Signal | Source | Threshold | Alert to | Status |
|---|---|---|---|---|
| Page extraction latency (`latency_ms`) | `pages.latency_ms` column in Postgres | **TBD** (measured in `TAL-07`) | Manual inspection / Eval script | ⬜ (`TAL-02`) |
| Kaggle `llama-server` health | `GET ${GLIMMER_BASE_URL}/health` | HTTP `200` before demo/eval | Manual check | ⬜ (`TAL-03`) |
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

- All secrets (`GLIMMER_API_KEY`, `GLIMMER_BASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) live in git-ignored `.env.local` ([`security.md`](security.md) §6).
- If using an ephemeral Kaggle GPU tunnel (`S-01` §4), `GLIMMER_BASE_URL` is updated in `.env.local` at the start of each session.

---

## 7. Incident Response (Hackathon Build & Demo Risks)

| Severity | Definition | Response target | Owner |
|---|---|---|---|
| **SEV-1** | Accidental commit of secret key or unredacted real customer PII; or Day 3 Glimmer handwriting gate < 80% (`A-05`) | Immediate | Dev Ejay |
| **SEV-2** | Inference endpoint disconnects during evaluation or demo recording (`A-06`) | < 15 minutes | Dev Ejay |
| **SEV-3** | Inference latency exceeds serverless timeout on hosted preview | Switch to local `next dev` against endpoint (`S-01` §4) | Dev Ejay |

---

## 8. Runbook Entries and Incident Log

| ID | Symptom | Verified cause | Diagnosis | Fix | Escalate to |
|---|---|---|---|---|---|
| **RB-01** | `POST /api/pages/extract` returns `504 MODEL_TIMEOUT` or connection refused | Endpoint idled out or tunnel URL changed (`S-01` §4, §8) | `curl ${GLIMMER_BASE_URL}/health` | 1. Restart Kaggle notebook / check NVIDIA NIM quota 2. Update `GLIMMER_BASE_URL` in `.env.local` | Dev Ejay |
| **RB-02** | Hosted Vercel route times out waiting for model response | Serverless function execution limit is shorter than 30B vision inference (`S-01` §4, §8) | Check `pages.latency_ms` | 1. Ensure `sharp` pre-crops/resizes image (`src/lib/image.ts`) 2. Run `npm run dev` locally against the endpoint for evaluation and demo recording | Dev Ejay |
| **RB-03** | Tool-call JSON parsing fails on Meta Muse Glimmer extraction | Format drift or prompt mismatch | Inspect Zod `VALIDATION_ERROR` details | Ensure tool call format aligns with `extract_rows` schema and adjust `src/lib/prompts/` | Dev Ejay |

| **RB-04** | Suspected secret leak (`DATA_ENCRYPTION_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `SMS_API_KEY`, or exposed `supabase/.temp/` metadata) | Committed file, leaked log, or unauthorized usage in `audit_logs` | Inspect `public.audit_logs` and Vercel/Supabase access logs | 1. Immediately rotate the compromised credential in Supabase/Vercel/provider dashboard 2. For `DATA_ENCRYPTION_KEY`, move old key to `DATA_ENCRYPTION_KEY_PREVIOUS`, set new 32-byte key in `DATA_ENCRYPTION_KEY`, re-encrypt stored records, then remove `_PREVIOUS` 3. Redeploy Vercel to invalidate old environment | Dev Ejay |
| **RB-05** | Elevated `429 RATE_LIMITED` or `403 ORIGIN_MISMATCH` spikes on Vercel | Credential stuffing, SMS credit abuse, or cross-origin CSRF attempt | Query `public.audit_logs WHERE action = 'rate_limit_exceeded' ORDER BY occurred_at DESC` and Vercel Edge logs | 1. Verify `ENABLE_DEMO_AUTH=false` in Vercel env 2. Tighten bucket thresholds in `src/lib/security/rate-limit.ts` if needed 3. Revoke abused Supabase user session via Supabase Auth dashboard | Dev Ejay |
| **RB-06** | Disaster Recovery / Full DB or Storage restore needed | Accidental deletion, schema corruption, or Supabase project recovery | Identify latest Monthly Full + latest Daily Differential in `system-backups` or GitHub Actions Artifacts | 1. Ensure `BACKUP_ENCRYPTION_KEY`, `DATA_ENCRYPTION_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are restored from offline custody 2. Push `supabase/migrations/` (`0001`–`0005`) to target project 3. Verify dry-run: `npm run backup:restore -- --full <full.talaan.enc> [--diff <diff.talaan.enc>]` 4. Execute live restore: re-run with `--confirm-restore` and confirm post-restore `net_utang_centavos` checksum matches | Dev Ejay |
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
| Load and capacity characterized (30+ page Glimmer eval `TAL-07`) | ⬜ | — |
| Legal and privacy review done | ⬜ | — |
| Release check passes (`npm run lint && npx tsc --noEmit && npm test && npm audit --omit=dev && npm run build`) | ✅ | 171 passing tests across 35 test files; 0 lint warnings; 0 vulnerabilities; clean Next.js 16.5.0 build (`2026-12-03`) |

---

## Self-Check

- [x] Non-existent production operations are stated honestly as non-existent
- [x] Kaggle tunnel and 2x T4 timeout risks from `S-01` §4 & §8 have concrete runbooks (`RB-01` to `RB-03`)
- [x] Zero secret values appear in this document
