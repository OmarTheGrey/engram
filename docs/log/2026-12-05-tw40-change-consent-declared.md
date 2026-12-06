---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW40
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/consent.ts
  - packages/core/src/policy/consent.ts
  - packages/core/src/side-tables.ts
  - packages/core/test/unit/plane/consent-declared.test.ts
  - packages/core/test/property/consent.test.ts
  - "make test-one T=packages/core/test/unit/plane/consent-declared.test.ts"
supersedes: none
---

**What.** For card TW40, a person declares, lists and withdraws consent opt-outs of their own person scope: the side table `consent_opt_outs` (migration 9), three plane calls and routes, `engram consent`, three MCP tools, a terminal screen and an inspector page.

**Why.** ADR 0052 left opt-outs to the policy file, and "Consent has no surface" (G6).

**Result.** A declared topic denies a covered write and acceptance (`engram/write/consent`); each change is one `gate` event; offboarding deletes the rows. Pilot-run code edited: `plane/write.ts`, `plane/promote.ts`, `plane/adopt.ts`, `plane/commit.ts`, `plane/offboard.ts`, `policy/consent.ts`, `policy/evaluate.ts`, `policy/promotion.ts`, `plane.ts`, `index.ts`, `dogfood.ts` (two rule ids), `db/migrate.ts`, `server/src/routes.ts`, `contract.ts`. Registered bytes: a golden from main's code; `h1-leakage` and both residue rows moved. Six named rows were not completed in this pass, as the review found; the fix pass reruns them, names every hash and corrects the residue account (`2026-12-05-tw40-change-review-fix-pass.md`).

**Consequence.** Cards TW8, TW11, TW18 and TW28 register their side tables in `side-tables.ts`.
