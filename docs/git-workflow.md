# Git Workflow & Release Automation: Talaan

**Project:** Talaan — Notebook-to-Ledger Agent for Sari-Sari Stores
**Date:** 2026-12-08
**Version:** 1.0
**Owner:** Dev Ejay
**Status:** Active
**Source of truth:** [`foundation.md`](foundation.md)
**Related:** [Build](build.md) · [Ops](ops.md) · [Test plan](test-plan.md) · [Grounding](grounding.md)

---

## 1. Branch Topology

| Branch | Role | Deployment Target | Merge Rule |
|---|---|---|---|
| `feat/*`, `fix/*`, `issue/*`, `chore/*` | Short-lived work branches cut from `origin/staging` | None | Squash-merged into `staging` via PR; branch deleted on merge |
| `staging` | Integration and verification branch | Vercel Preview (via Vercel Git integration) | Receives squash-merged PRs from work branches after CI passes |
| `main` | Protected release branch | Vercel Production (via Vercel Git integration) | Protected (`ci` status check + PR required; no direct push, force push, or delete) |

---

## 2. Daily Commit & PR Automation (`npm run ship`)

Run `npm run ship` to branch, verify, commit, push, open a PR to `staging`, wait for CI, and squash-merge into `staging`:

```bash
npm run ship -- feat "add customer receipt filter"
npm run ship -- fix "handle blank receipt image"
npm run ship -- issue 42 "fix balance rounding"
npm run ship -- chore "update dependencies"
npm run ship                                        # Interactive prompt
```

Optional flags: `--dry-run` (prints plan without mutating Git) and `--no-merge` (opens PR to `staging` without auto-merging).

### Execution steps (`scripts/ship.mjs`)

1. Verifies `gh auth status` and non-empty working-tree changes.
2. Runs `findForbiddenFiles` (`scripts/lib/ship-helpers.mjs`) to block `.env*` (except `.env.example`), `*.pem`, `backups/*.talaan.enc`, and `supabase/.temp/*`.
3. Cuts `<type>/<slug>` from `origin/staging` (or reuses the current non-protected work branch).
4. Runs `npm run lint`, `npx tsc --noEmit`, and `npm test`; aborts before committing on failure.
5. Commits with a Conventional Commit title (and `Closes #<num>` for `issue`), pushes, opens a PR targeting `staging`, waits for GitHub Actions check `ci`, squash-merges (`--squash --delete-branch`), and pulls `staging`.
6. **Stops at `staging`.** `main` is never modified automatically.

---

## 3. Human-Gated Promotion to `main` (`npm run ship:promote`)

Promotion from `staging` to `main` requires explicit owner action after verifying the `staging` Preview deployment and green CI:

```bash
npm run ship:promote
```

1. Lists every commit in `origin/main..origin/staging`.
2. Requires typing `promote` verbatim before opening the PR (`staging` → `main`).
3. Does **not** auto-merge; the owner reviews the PR and `ci` status on GitHub and merges manually.

---

## 4. CI Checks & Branch Protection

- **Workflow:** `.github/workflows/ci.yml` runs job `ci` on `pull_request` and `push` to `staging` and `main` (`npm install`, `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run build`).
- **Vercel Hosting:** Vercel's Git integration handles Preview (`staging`) and Production (`main`) deployments; GitHub Actions runs CI checks only.
- **Branch Protection on `main`:** Enforces PRs, passing `ci` status check (`strict: true`), `enforce_admins: true`, `required_approving_review_count: 0`, and blocks force pushes and branch deletions.

---

## Self-Check

- [x] `npm run ship` strictly targets `staging` and never modifies `main`
- [x] `npm run ship:promote` requires explicit `promote` confirmation and manual PR merge
- [x] Secret guard blocks `.env*` (except `.env.example`), `*.pem`, encrypted backups, and `supabase/.temp/*`
