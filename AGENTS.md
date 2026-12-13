# Talaan — Agent Rules

## 1. Source of Truth and Reference Order

**`docs/foundation.md` is the canonical source of truth for this project.** Confirm any product fact there first. If another document or this file conflicts with it, resolve the conflict in `docs/foundation.md`, then propagate.

**`docs/grounding.md` is the anti-hallucination protocol.** Every agent must follow its evidence hierarchy, canonical status marks (✅ 🟡 ⬜ ❌), claim rules, and stop-and-ask triggers. Never invent facts, numbers, dates, partners, or capabilities.

**`docs/` is the first place to look for context** — before reading code and before asking. Read in this order:

1. `docs/foundation.md` — foundation, lifecycle stage, active modules, source of truth
2. `docs/grounding.md` — evidence hierarchy and anti-hallucination rules
3. `docs/evidence.md` — verified sources, claims ledger, pinned dependencies, entities
4. `docs/glossary.md` — canonical terms, roles, and states
5. `docs/brd.md` — business requirements with as-built status
6. `docs/bpd.md` — commercial readiness, canonical business model, what is still open
7. `docs/prd.md` — personas, requirements, canonical roadmap
8. `docs/sad.md` — architecture, canonical pinned tech stack
9. `docs/sdd.md` — subsystems, configuration, error handling
10. `docs/data-model.md` — schema, state transitions, retention, invariants
11. `docs/api.md` — endpoint contracts and error catalog
12. `docs/security.md` — assets, trust boundaries, threat model, review status
13. `docs/dsd.md` — design system, tokens, accessibility
14. `docs/test-plan.md` — test levels, requirement traceability, quality gates
15. `docs/flow.md` — honest status map: what is built, gated, simulated, or planned
16. `docs/build.md` — setup, commands, guardrails, known issues, Definition of Done
17. `docs/ops.md` — environments, deploy, rollback, monitoring, incident runbooks
18. `docs/sprint.md` — sprint backlog: stories, acceptance criteria, priorities, traces
19. `docs/adr/` — accepted architectural and design decision records
20. `docs/git-workflow.md` — branching, `npm run ship` automation, `staging` gate, CI, and `main` promotion

`docs/index.md` maps the whole suite and defines fact ownership.

---

## 2. Mandatory Universal Agent Skills

Every agent operating on this codebase must adhere to these five universal execution skills:

1. **`caveman` (Communication & Token Efficiency):**
   - Active at all times in chat and status output.
   - Terse, technical, answer-first. All fluff, pleasantries, hedging, and ceremony deleted.
   - Every file path, symbol, line number, command, error, and code snippet preserved verbatim.

2. **`ponytail` (Code Economy & Anti-Bloat):**
   - The best code is code never written. Solve tasks with the smallest complete working diff.
   - Reuse existing utilities, hooks, types, and components before adding new code.
   - Zero speculative code, unnecessary wrappers, or premature abstractions (YAGNI).
   - Never cut: security, validation at trust boundaries, error handling, accessibility, or non-trivial tests.
   - Always conclude completions with 1-2 lines on what was skipped/untested and known risks.

3. **`impeccable` (Frontend Design & UI/UX Craft):**
   - Mandatory for every UI screen, component, styling, layout, or design token task.
   - Strictly follow tokens in `docs/design.md` ("The Notebook, Kept"; no arbitrary hex colors).
   - Ensure visual hierarchy, minimum 48x48 touch targets, high contrast in Daylight Mode, responsive layouts, and proper empty/error states. Avoid generic AI design tropes.

4. **`grill-me` (Requirement Clarification & Stop-and-Ask):**
   - Trigger when requirements, edge cases, acceptance criteria, or `TBD` decisions are ambiguous.
   - Interview the user to lock down choices before writing code, rather than guessing. Follow `docs/grounding.md` §6 triggers.

5. **`tdd` (Test-Driven Verification):**
   - Enforce Red-Green-Refactor when building features or fixing defects.
   - Write failing tests first to establish requirements; write the minimal code to pass them.
   - Never mark a feature or story ✅ without actual passing test execution per `docs/test-plan.md`.

---

## 3. Active Domain Modules

Active in `docs/foundation.md` §0; their rules are non-negotiable:

- **Payments and ledger (`docs/modules/payments-ledger.md`):** Active for Talaan's Two-Phase Bookkeeping & *Utang* Ledger (`Prepare` extraction via `POST /api/pages/extract` → human `Confirm` via `POST /api/pages/[id]/confirm`, confirmation idempotency, fail-closed integer-centavo math in `src/lib/ledger/` and `numeric(10,2)` in Postgres, zero LLM arithmetic).
- **AI component (`docs/modules/ai-component.md`):** Active for **Google Gemini API** via `src/lib/model.ts` (`gemini-3.1-flash-lite` primary + automatic `gemini-2.5-flash` backup failover per `ADR-0006`; mandatory human-in-the-loop confirmation before DB balance updates, Zod schema validation in `src/lib/schemas.ts`, no UI pills/badges exposing raw LLM names, `model` column logged on `pages` and `reminders` server-side).
- **Mobile client:** Inactive (deleted; Talaan is a mobile-first Next.js web app governed by `docs/design.md`).

---

## 4. Code & Component Architecture

**Always break large view or logic files into modular sub-units.** Any screen, component, or service that grows beyond ~150 lines must be split into a structured folder:

```
src/app/[route]/
  page.tsx           ← thin shell: owns primary state, effects, and composition
src/components/[feature]/
  SomeList.tsx       ← receives props, emits events via callbacks
  SomeDrawer.tsx     ← self-contained form state; calls submit callback
```

Rules:
- Shell / screen files hold primary state and data fetching; their return is a short composition.
- Sub-components receive data via props and communicate up via callbacks (e.g., `onUpdate`, `onSubmit`).
- Modals / drawers own internal form validation and reset; they call an `onSubmit` callback with validated data.
- Shared types live in `src/types/` (`src/types/ledger.ts`) and are imported everywhere — never re-declare duplicate interfaces.
- Shared UI patterns live in `src/components/shared/`.
- No `any` casts unless strictly unavoidable; prefer explicit TypeScript/type safety.

---

## 5. Design System & Frontend

`src/app/globals.css` is the token authority. Full specification: `docs/design.md` ("The Notebook, Kept").

- Brand colors: Analysis Pad Paper ground (`#F2F5EC`), Notebook Sheet surface (`#FFFFFF`), Ruled line divider (`#D5DEC6`), Graphite Pencil text (`#23262B`), Muted Sage secondary text (`#5B6457`), Ballpen Blue primary action/ink (`#1E3FAE`), Red Margin rule/discrepancy (`#C8302F`), Highlighter Marker review background (`#FFE14D`), and Paid stamp (`#1F7A4D`). Use semantic tokens from `src/app/globals.css` — never hardcode hex values.
- Typography: Zero monospace. `Bricolage Grotesque` (`--font-display`) for headings, `Atkinson Hyperlegible Next` (`--font-sans` with `tabular-nums`) for all UI, body, peso amounts, and running totals; `Caveat` (`--font-hand`) strictly quarantined to `.notebook` original-handwriting quote blocks.
- Appearance: **High-Contrast Daylight Mode (Light Mode)** is the supported appearance. Dark Mode is TBD.
- Language: **English UI across all screens and documentation.** All interface copy, buttons, table headers, forms, dialogs, and error messages are written in clear, concise English. Taglish is strictly quarantined to the reminder SMS draft generator output and prompt (`src/components/customers/ReminderCard.tsx`, `src/lib/prompts/reminder.ts`) and original handwritten quotes (`.notebook`).
- Signature verification elements: `RedMarginGutter` (left `2px solid #C8302F` status column) and `TwoPlyProofBar` (sticky bottom `Written Total` vs. `Computed Total` reconciliation bar).
- Navigation & Action Patterns: Floating top dock (`AppHeaderNav.tsx`) with animated `GooeyNav` tabs (`Notebook`, `Customers`, `Summary`). Extended pill Scan Page FAB anchored at fixed bottom-right (`fixed bottom-5 sm:bottom-6 right-4 sm:right-6 z-30`) with `pb-28` container safe-scroll padding.
- Status presentation: every status must pair a label with an icon or shape, never color alone (`docs/glossary.md` §3).
- **Animation & Smooth Motion Stack:**
  - Base design standard: **Impeccable** (`impeccable`) for craft checks, touch targets (≥48×48px), and spacing rhythm.
  - **Lenis** for smooth, normalized momentum scrolling across mobile and desktop viewports.
  - **GSAP** for authored paper choreography, hero settling sequences, and stamp press physics.
  - **Motion** (`motion/react`) for declarative layout motion, route enters, and shared element state transitions.
  - **FormKit** (`@formkit/auto-animate`) for fluid list row insertions, deletions, and validation feedback.
- **Strict Prohibited "Don'ts":**
  - **Do NOT remove or whiten the background:** `#F2F5EC` analysis pad paper ground and `#E3E9D3` desk with organic SVG fiber grain must permanently stay intact.
  - **No pill badges:** Zero `rounded-full`/`rounded-pill` tag clouds or status chips. Use physical stamps or text paired with Lucide icons.
  - **No monospace typography:** Zero `font-mono` or `<code>`—use `Atkinson Hyperlegible Next` with `tabular-nums` for all numbers and tables.
  - **No random "FIG//":** Zero schematic or blueprint coordinate tags ("FIG 01 //", "FIG //").
  - **No decorative gradients:** Solid flat ink colors only; repeating hairline `.ruled` is the sole functional exception.
  - **No glassmorphism:** Zero translucent frosted glass or `backdrop-blur` on paper sheets—surfaces are opaque physical paper.
  - **No emoji as interface icons:** Zero raw Unicode emojis (⚡, 📶, ℹ, ▲)—use Lucide SVG icons paired with explicit text.

---

## 6. Data Layer & Backend

- **Reuse first.** Check existing services (`src/services/`), hooks (`src/hooks/`), shared utilities (`src/lib/ledger/`, `src/lib/model.ts`), and schemas (`src/lib/schemas.ts`) before writing new code.
- Screens and UI consume data through services/hooks. Do not introduce mock/placeholder arrays when a real service or schema exists.
- Invariants, state machine rules, and authorization boundaries (Postgres RLS by `stores.owner_id = (select auth.uid())`) must be enforced server-side and in the database layer, not client-side (`docs/security.md` §5).
- Follow `supabase-postgres-best-practices` on all SQL migrations, indexes, `numeric(10,2)` columns, and RLS policies.

---

## 7. Environments & Secrets

- **Never put a secret in client-bundled variables (`NEXT_PUBLIC_*`)**, repository files, logs, or chat.
- **Never use unverified models.** Google Gemini API (`gemini-3.1-flash-lite` primary + `gemini-2.5-flash` automatic backup via `GEMINI_API_KEY`) is the canonical engine (`ADR-0006`).
- **Hosted non-production environments** are demo/test only (`docs/build.md` §13). Never describe them as "live" or "in production."
- **Irreversible commands** (`supabase db reset`, `DROP TABLE`, `git push --force`): ask before running.
- Default to local/dev stack for all seed and migration scripts. Confirm targets before running.

---

## 8. Git & Development Workflow

- Inspect freely in read-only mode (`git status`, `git log`, `git diff`). Never commit, amend, or push without explicit permission.
- **Staging-first branch flow:** See [`docs/git-workflow.md`](docs/git-workflow.md). Use `npm run ship -- <feat|fix|bug|issue|chore> "<message>"` to branch from `staging`, verify, commit, open a PR, and squash-merge into `staging`. Never promote `staging` → `main` without explicit user confirmation via `npm run ship:promote`.
- **Plan first.** For every implementation task:
  1. State what files will be created or modified.
  2. List the specific changes per file.
  3. Call out potential gotchas (type constraints, migrations, shared impacts).
  4. Wait for user confirmation, then execute.
- If a task lacks necessary context or decisions, **stop and ask** (use `/grill-me` or ask directly per `docs/grounding.md` §6) rather than guessing.

---

## 9. Validation & Quality Gates

Run before every completion report:
```bash
npm run lint           # zero warnings tolerated
npx tsc --noEmit       # no new `any` or type errors
npm test               # Vitest unit/contract tests must pass (once installed in TAL-04)
```

Quality criteria:
- Every acceptance criterion in `docs/sprint.md` must be satisfied for a story to be Done (`✅`).
- Tests use **Vitest** (`vitest`). Do not introduce unapproved test runners without an ADR.
- Run `npm run lint && npx tsc --noEmit && npm test && npm run build` before any release/demo build (`docs/ops.md` §2).

---

## 10. Keeping Documentation True

- Any change to feature status must update `docs/flow.md` in the same change.
- Any change to a product fact must update `docs/foundation.md` in the same change.
- Any new architectural decision or resolved question from `foundation.md` §14 must be recorded in `docs/adr/`.
- Any new claim, number, or external dependency must be recorded in `docs/evidence.md`.
- Never document an unbuilt capability as working. Use `docs/grounding.md` status marks.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
