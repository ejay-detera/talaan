# Architecture and Decision Records: Talaan

**Project:** Talaan — Notebook-to-Ledger Agent for Sari-Sari Stores
**Date:** 2026-10-27
**Version:** 1.0
**Owner:** Dev Ejay
**Status:** Active
**Source of truth:** [`foundation.md`](../foundation.md)
**Related:** [Foundation §14](../foundation.md) · [Grounding](../grounding.md) · [Evidence](../evidence.md)

---

> **Purpose.** Each open decision in [`foundation.md`](../foundation.md) §14 is resolved here, once, with the reasoning kept. An agent that finds an accepted ADR **follows it**; it does not re-decide.
>
> **An ADR records a decision, not an implementation.** Whether it is built is answered by [`flow.md`](../flow.md).

---

## 1. Rules

1. One decision per file: `ADR-NNNN-short-title.md`. Copy [`ADR-0000-template.md`](ADR-0000-template.md).
2. **Accepted ADRs are immutable.** To change one, write a new ADR that **supersedes** it and mark the old one `Superseded by ADR-NNNN`.
3. A decision that answers a `foundation.md` §14 question: update that row's **Status** and **ADR** columns in the same change. If the decision changes a product fact, update `foundation.md` too.
4. Decide with evidence. Cite [`evidence.md`](../evidence.md) rows; record assumptions as `A-NN`.
5. Record **rejected options** and why. This is what prevents an agent re-proposing them.
6. Statuses: `Proposed` → `Accepted` / `Rejected` → (`Superseded`).

## 2. When to Write One

Write an ADR when the decision is hard to reverse, affects more than one document, constrains future work, or was debated. Examples: stack choice, auth model, tenancy model, data retention, integration approach, a deliberate scope cut, a deliberate gate.

Do **not** write one for reversible implementation detail.

## 3. Index

| ADR | Title | Status | Date | Answers | Supersedes | Affects |
|---|---|---|---|---|---|---|
| `ADR-0001` | Two-Phase Split (`Prepare` vs. `Confirm`) and Deterministic Centavo Ledger Math (`src/lib/ledger`) | Accepted | 2026-10-27 | Foundation `Q1`, `Q2`, `Q3` | — | `foundation.md`, `sad.md`, `sdd.md`, `data-model.md`, `api.md`, `modules/payments-ledger.md` |
| `ADR-0002` | Dual Model Provider Switch (`MODEL_PROVIDER=glimmer\|gemini`) with Mandatory Glimmer Gate/Eval/Demo Policy | Superseded by `ADR-0003` | 2026-10-27 | Foundation `Q5` | — | `foundation.md`, `sad.md`, `sdd.md`, `modules/ai-component.md`, `test-plan.md` |
| `ADR-0003` (a) | Atomic Ledger Confirmation via Postgres RPC (`confirm_page`) | Accepted | 2026-10-28 | Foundation `Q1`, `Q2` | — | `data-model.md`, `api.md`, `sdd.md`, `security.md` |
| `ADR-0003` (b) | Pure Meta Muse Glimmer 30B Open-Weights Execution (Retiring Gemini) | Superseded by `ADR-0006` | 2026-11-02 | Foundation `Q6` | `ADR-0002` | `foundation.md`, `sad.md`, `sdd.md`, `modules/ai-component.md`, `build.md`, `ops.md`, `evidence.md` |
| `ADR-0004` | OWASP Top 10:2021 Security Hardening Baseline & AES-256-GCM Encryption at Rest (SAM Deployed System) | Accepted | 2026-12-03 | Security §10 #1, #2 | — | `foundation.md`, `security.md`, `data-model.md`, `api.md`, `ops.md`, `test-plan.md`, `flow.md`, `build.md`, `evidence.md`, `sprint.md` |
| `ADR-0005` | Encrypted Monthly Full + Daily Differential Backups & Disaster Recovery (SAM Phase 2) | Accepted | 2026-12-03 | SAM Phase 2 | — | `ops.md`, `security.md`, `data-model.md`, `api.md`, `build.md`, `test-plan.md`, `flow.md`, `sprint.md` |
| `ADR-0006` | Migrate AI Engine to Google Gemini API (`gemini-3.1-flash-lite` Primary + `gemini-2.5-flash` Backup) | Accepted | 2026-12-03 | Foundation `Q6` (SAM Phase 3) | `ADR-0003` (b) | `foundation.md`, `sad.md`, `sdd.md`, `modules/ai-component.md`, `api.md`, `build.md`, `ops.md`, `security.md`, `evidence.md`, `flow.md`, `test-plan.md`, `sprint.md` |
| [`ADR-0007`](ADR-0007-owner-ledger-aging-and-costs.md) | FIFO aging, unapplied credit, and wholesale cost recognition | Accepted | 2026-12-03 | Owner bookkeeping | — | `foundation.md`, `data-model.md`, `api.md`, `modules/payments-ledger.md` |
| [`ADR-0008`](ADR-0008-owner-reminder-dispatch.md) | Shared SMS and email reminders | Accepted | 2026-12-03 | Owner reminder delivery and retention | — | `foundation.md`, `security.md`, `api.md`, `ops.md` |
| [`ADR-0009`](ADR-0009-admin-read-only-oversight.md) | Read-Only System Administration Oversight & Step-Up Backup Download | Accepted | 2026-12-08 | SAM System Administration Oversight | — | `security.md`, `api.md`, `data-model.md`, `flow.md`, `ops.md` |

## 4. Decision Ownership

| Decision area | Owner | Approver |
|---|---|---|
| Product scope & UX (`impeccable`) | Dev Ejay | Dev Ejay |
| Architecture & Data Model | Dev Ejay | Dev Ejay |
| Security and privacy | Dev Ejay | Dev Ejay |
| Legal and regulatory review | Counsel not engaged (`TBD`) | — |

## Self-Check

- [x] Every Accepted ADR appears in §3
- [x] Every answered `foundation.md` §14 row links its ADR or section
- [x] Decision ownership assigned to Dev Ejay
