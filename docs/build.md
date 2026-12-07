# Build Guide: Talaan

**Project:** Talaan — Notebook-to-Ledger Agent for Sari-Sari Stores
**Date:** 2026-10-27
**Version:** 1.0
**Owner:** Dev Ejay
**Status:** Active
**Source of truth:** [`foundation.md`](foundation.md)
**Related:** [SAD](sad.md) · [SDD](sdd.md) · [Flow](flow.md) · [Test plan](test-plan.md) · [Ops](ops.md) · [Security](security.md) · [Evidence](evidence.md)

---

> **Source-of-truth rule.** [`foundation.md`](foundation.md) is canonical. Resolve conflicts there first, then propagate.
>
> **As-built.** This file records the real setup, commands, guardrails, and known issues as of `2026-10-27`, clearly distinguishing installed scripts from planned scripts (`TAL-01` to `TAL-07`). See [`grounding.md`](grounding.md).

---

## 1. Prerequisites

Mirrored in [`evidence.md`](evidence.md) §5:

| Tool | Version | Purpose |
|---|---|---|
| **Node.js** | `>= 20.x` (`@types/node: ^20` in `package.json`) | Next.js 16 runtime and build tooling |
| **npm** | `>= 10.x` (`package-lock.json` lockfileVersion 3) | Package management |
| **Supabase Project / CLI** | `npx supabase` (⬜ `TAL-01`) | Postgres schema migrations, Auth, RLS, and private Storage bucket |
| **Kaggle Account (Phone Verified)** | GPU T4 × 2 enabled (`S-01` §4, §11) | Running `llama.cpp` `llama-server` with **Meta Muse Glimmer 30B** (`Q4_K_M` GGUF) |
| **Cloudflare Tunnel (`cloudflared`) or `ngrok`** | Latest binary on Kaggle | Exposing Kaggle `llama-server` to Next.js via `GLIMMER_BASE_URL` |

---

## 2. Initial Setup

```bash
git clone <REPO_URL>
cd talaan
npm install
# Create .env.local (git-ignored) with the variables listed in §3
```

---

## 3. Environment Variables

Names and purpose only. **Never commit or paste a real secret value.**

**Client variables** (`.env.local` — bundled into browser code via `NEXT_PUBLIC_*`; never put secrets here):

| Variable | Purpose | Required for |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | Auth & client initialization (`TAL-01`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public anonymous key (enforces Postgres RLS) | Auth & RLS queries (`TAL-01`) |

**Backend server-only variables** (git-ignored `.env.local`):

| Variable | Purpose | Notes |
|---|---|---|
| `GEMINI_API_KEY` | Google Gemini API key | Required for vision extraction, reminder drafting, and Ask Talaan (`ADR-0006`) |
| `GEMINI_MODEL` | Primary Gemini model override | Defaults to `gemini-3.1-flash-lite` |
| `GEMINI_BACKUP_MODEL` | Automatic failover backup model | Defaults to `gemini-2.5-flash` |
| `GEMINI_BASE_URL` | Gemini OpenAI-compatible HTTPS URL | Defaults to `https://generativelanguage.googleapis.com/v1beta/openai/` (SSRF-validated) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase privileged key | Required in production for Postgres rate limiting (`check_rate_limit`), append-only `audit_logs`, and demo cleanup cron; never expose to client |
| `BACKUP_ENCRYPTION_KEY` / `_PREVIOUS` | Dedicated 256-bit AES-256-GCM key (+ rotation key) for encrypted `.talaan.enc` backup archives | Required for `GET /api/cron/backup`, `.github/workflows/scheduled-backup.yml`, and `npm run backup*` (`ADR-0005`) |
| `BACKUP_RETENTION_DAYS` | Retention window in days (default `60` — 2 monthly chains) | Chain-aware pruning protects active Full baselines |
| `DATA_ENCRYPTION_KEY` | 32-byte (256-bit) hex or base64 key for AES-256-GCM at-rest encryption | Required server-only key encrypting `customers.phone_optional`, `reminders.message`, and `notebook-pages` photo blobs (`ADR-0004`, OWASP A02) |
| `DATA_ENCRYPTION_KEY_PREVIOUS` | Optional prior 32-byte AES-256 key | Enables zero-downtime key rotation during decryption fallback (`src/lib/security/crypto.ts`) |
| `CRON_SECRET` | 32+ random bytes secret token | Authenticates Vercel Cron `GET /api/cron/cleanup-demo` via constant-time `safeTimingEqual` |
| `ENABLE_DEMO_AUTH` | `"true"` or `"false"` (default `"false"`) | Production kill-switch for anonymous `POST /api/auth/demo` (`403 DEMO_DISABLED` when unset/false) |
| `SMS_API_KEY` / `SMS_API_URL` | SMS API PH key & HTTPS endpoint | Server-only; `SMS_API_URL` validated against SSRF (`assertSafeOutboundUrl`, OWASP A10) |

---

## 4. Local Development

```bash
npm run dev
```

Opens [http://localhost:3000](http://localhost:3000).

**Planned database migration & seed commands (`TAL-01`):**

```bash
npx supabase db push      # Apply supabase/migrations/ (⬜ Planned in TAL-01)
npm run seed              # Seed Demo Store ("Aling Nena's Sari-Sari Store") (⬜ Planned in TAL-01)
```

**Every seed script defaults to the local/dev target.** Confirm the target before running.

---

## 5. Running the App & Demo Account

```bash
npm run dev
```

**Demo Store Account (`TAL-01` — ⬜ Planned):**
- Accessible via the 1-tap **"Try Demo Store (Aling Nena's Sari-Sari Store)"** button on `/login`.
- Uses only synthetic or consented/redacted notebook pages (`S-01` §4, §8).

---

## 6. Validation

Run before every completion report (`AGENTS.md` §9):

```bash
npm run lint              # ESLint 9 (currently installed & passing)
npx tsc --noEmit          # TypeScript 5 strict type-check (currently installed & passing)
npm test                  # Vitest unit & contract tests (⬜ Planned in TAL-04)
```

### Definition of Done

- [ ] Every acceptance criterion in [`sprint.md`](sprint.md) is met
- [ ] `npm run lint`, `npx tsc --noEmit`, and `npm test` pass with zero errors and zero new `any`
- [ ] Tests exist per [`test-plan.md`](test-plan.md) §5
- [ ] [`flow.md`](flow.md) status updated in the same change
- [ ] Product-fact changes propagated to [`foundation.md`](foundation.md)
- [ ] New dependencies and versions recorded in [`evidence.md`](evidence.md) §5

---

## 7. External Service Bootstrap (Kaggle `llama-server` for Muse Glimmer — ⬜ `TAL-03`)

Per `S-01` §4 and §8, **Meta Muse Glimmer 30B** runs on a Kaggle notebook with **GPU T4 × 2**:

1. **One-time Kaggle Dataset Cache:** Build `llama.cpp` (`llama-server` with CUDA T4 compute capability `75`) and download **Muse Glimmer 30B Q4_K_M GGUF** (`~16.8 GB`) + vision projector (`~1.4 GB`). Save both into a private Kaggle Dataset so subsequent sessions start without recompiling or re-downloading.
2. **Per-Session Startup:**
   - Start `llama-server` with `--model`, `--mmproj`, `--jinja` (for tool calling), `--ctx-size 32768`, and `--api-key <GLIMMER_API_KEY>`.
   - Start Cloudflare (`cloudflared tunnel --url http://localhost:8080`) or `ngrok` tunnel.
3. **Connect Next.js:** Copy the tunnel URL into `.env.local` as `GLIMMER_BASE_URL` and set `MODEL_PROVIDER=glimmer`.

| Variable set afterward | Where its value comes from |
|---|---|
| `GLIMMER_BASE_URL` | Ephemeral Cloudflare / ngrok tunnel URL printed in the Kaggle notebook |
| `GLIMMER_API_KEY` | Secret token passed to `llama-server --api-key` |

---

## 8. Known Issues and Drift

| # | Issue or doc drift | Impact | Status |
|---|---|---|---|
| 1 | Domain dependencies (`@supabase/supabase-js`, `openai`, `zod`, `sharp`, `vitest`) are not yet installed in `package.json` | Scheduled for installation in `TAL-01`, `TAL-02`, and `TAL-04` | ✅ Resolved 2026-10-27 |
| 2 | `src/app/globals.css` currently contains default `create-next-app` variables and a dark-mode media query instead of [`docs/design.md`](design.md) Daylight tokens | Scheduled for replacement in `TAL-05` | ✅ Resolved 2026-10-27 |
| 3 | Template placeholders (`[PROJECT_NAME]`, etc.) across all 19 `docs/` files | Resolved on `2026-10-27` across full suite | ✅ Resolved 2026-10-27 |
| 4 | `supabase/.temp/*` tracked in Git and duplicate `0002_` migration prefix prevented `credit_limit` migration from applying | Untracked `supabase/.temp/`, added to `.gitignore`, renamed unapplied migration to `0003_counter_payments_and_credit_limit.sql`, added `0004_security_hardening.sql` | ✅ Resolved 2026-12-03 |

---

## 9. Code Patterns

Reuse before writing. Check `src/lib/`, `src/services/`, `src/hooks/`, `src/types/`, and `src/components/shared/` first.

**Add a feature end to end**
1. Types in `src/types/ledger.ts` and Zod schemas in `src/lib/schemas.ts`.
2. Deterministic business/math logic in `src/lib/ledger/` with Vitest unit tests first (`tdd`).
3. Route Handler in `src/app/api/[domain]/route.ts`; update [`api.md`](api.md).
4. Client service in `src/services/[name]-service.ts` and hook in `src/hooks/use-[name].ts`.
5. Screen shell in `src/app/[route]/page.tsx` composing modular sub-components (`< 150` lines per file).
6. Update [`flow.md`](flow.md) and [`test-plan.md`](test-plan.md) §3.

---

## 10. Scripts

Currently in `package.json`:
```bash
npm run dev      # Start Next.js development server
npm run build    # Production Next.js build
npm run start    # Start built Next.js server
npm run lint     # Run ESLint (zero warnings tolerated)
npm test         # Run Vitest unit & contract tests
npm run backup         # Create & verify Monthly Full / Daily Differential encrypted backup
npm run backup:verify  # Verify encrypted archive integrity & centavo checksum
npm run backup:restore # Dry-run verify (add --confirm-restore to execute restore)
npm run seed:admin     # Idempotently provision system admin from .env
npm run seed           # Idempotently seed 5 synthetic stores + 50 ledger entries (--clean removes)
npm run ship           # Branch from staging, verify, commit, PR, and squash-merge to staging
npm run ship:promote   # Interactive human-gated PR from staging to main
```

Planned scripts (`TAL-03`, `TAL-07`):
```bash
npm run eval     # Run 30+ page Muse Glimmer evaluation harness (⬜ TAL-07)
```

---

## 11. Build and Deployment

```bash
npm run lint
npx tsc --noEmit
npm run build
```

For the hackathon demo recording, running `npm run dev` locally against the active Kaggle tunnel is the primary recommended path (`S-01` §4, §8) to avoid serverless function timeouts on slow 2x T4 inference.

---

## 12. Safety Rules

Detail in [`security.md`](security.md) and [`modules/payments-ledger.md`](modules/payments-ledger.md):
- **Google Gemini API (`gemini-3.1-flash-lite` primary + `gemini-2.5-flash` backup, `ADR-0006`)** replaces Meta Muse Glimmer 30B for Vercel SAM deployment.
- **Never compute arithmetic in the LLM**; all math runs in `src/lib/ledger/` in integer centavos.
- **Never update customer balances without human confirmation** (`confirmed_by_user = true`).
- **Never commit real unredacted customer names, notebook photos, or `.env.local` secrets.**

---

## 13. Hosted Non-Production Environment

No hosted staging or production environment exists as of `2026-10-27`.

| Item | Status | Verified |
|---|---|---|
| Local Next.js Dev Server (`localhost:3000`) | ✅ Exists | 2026-10-27 (`package.json`) |
| Kaggle 2x T4 `llama-server` Tunnel | ⬜ Planned (`TAL-03`) | 2026-10-27 |
| Vercel Preview Deployment | ⬜ Optional / Planned | 2026-10-27 |
| Monitoring and alerting | ❌ Does not exist | 2026-10-27 |
| Production deployment | ❌ Does not exist | 2026-10-27 |

**Pre-demo checklist (`TAL-08`)**
- [ ] Start Kaggle 2x T4 `llama-server` (`muse-glimmer`) and verify tunnel health
- [ ] Confirm `MODEL_PROVIDER=glimmer` in `.env.local` and verify UI badge reads `Muse Glimmer 30B`
- [ ] Sign in via 1-Tap Demo Store on `/login`
- [ ] Upload a messy notebook page with a deliberate addition error, verify the **Two-Ply Proof Bar** and **Red Margin Gutter** highlight the discrepancy, confirm to ledger, and generate a Taglish reminder draft

---

## 14. Git Rules

Inspect freely read-only (`git status`, `git log`, `git diff`). Never commit, amend, or push without explicit permission (`AGENTS.md` §8).

Daily branch, commit, PR-to-`staging`, and gated `staging`-to-`main` release rules live in [`git-workflow.md`](git-workflow.md) (`npm run ship` and `npm run ship:promote`).

---


## Owner bookkeeping additions

Apply migrations 0007 and 0008 after the prior migrations, and `0009_admin_audit_indexes.sql` for admin audit index performance. Supply server-only `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, and `MAIL_FROM_ADDRESS` for Brevo SMTP. Set `MAIL_REPLY_TO` if replies use a different mailbox from the configured sender. Verify the relay in a hosted test environment with a synthetic recipient. Set server-only `ADMIN_EMAILS` (and `ADMIN_SEED_EMAIL`/`ADMIN_SEED_PASSWORD` locally) per `ADR-0009`.

## Self-Check

- [x] Installed vs. planned packages and scripts distinguished clearly
- [x] Known issues and open setup items catalogued in §8
- [x] Zero secret values appear in this guide
