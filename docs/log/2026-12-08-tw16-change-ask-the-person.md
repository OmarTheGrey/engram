---
date: 2026-12-08
author: claude-orchestrator
type: change
card: TW16
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/ask.ts
  - packages/core/src/plane/ask-mark.ts
  - packages/core/test/unit/plane/ask-owner.test.ts
  - packages/core/test/property/delegation.test.ts
  - packages/server/test/ask-person.test.ts
  - test/e2e/approvals.e2e.test.ts
  - "make test-invariants"
supersedes: none
---

**What.** Card TW16 built: `Plane.askPerson`, `answerAsk`, `asks`; the queue's `ask` and `answered`; refusals of a question's promotion and rewrite; erasure with its asker; `askProblem`; delegation generator 7; three routes, `twin_ask_person`, `memory_approve`'s answer, three commands, TUI buttons, the inspector's questions, the skill's loop, leak probes, ADR 0053's amendment.

**Why.** ADR 0063 decision 8: every refusal offers to ask the person.

**Result.** Pilot-run code edited: `packages/core/src/plane/approvals.ts`, `promote.ts`, `write.ts`, `offboard.ts`, `plane.ts`, `index.ts`, `oracle.ts`, `dogfood.ts`, `twin/profile.ts`; `packages/server/src/routes.ts`, `contract.ts`. Registered bytes: none moved. On the branch rebased onto ce2a4f4a (card TW10, merged after, touches no core or server code): every `RUNNER_FIXTURES` replay (tw-extract-fixture included) and `make bench BENCH=gatemem` made 0 new calls; rerun by their scripts, each equal to MANIFEST: h1-gate-mutation-audit, h1-quint-trace-replay, h1-audit-report, h1-consent-gate, h3-erasure-residue and its shred row, h1-policy-cases, h3-erasure-receipt, h1-drift-fixture, h5-procedure-scan, h1-injection-screen, h1-secret-guard; `ask-owner.golden.json` equal. Only `h1-leakage.json` moved, as the card names.

**Consequence.** Cards TW18, TW43 and TW52 build on it.
