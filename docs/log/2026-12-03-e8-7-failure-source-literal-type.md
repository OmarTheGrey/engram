---
date: 2026-12-03
author: claude-agent
type: failure
card: E8.7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/findings.test.ts
  - make lint
supersedes: none
---

**What.** `make lint` failed in tsc: the route test's actors typed `source` as string, not the literal the client requires.

**Why.** Vitest strips types, so the tests passed before the typecheck ran.

**Result.** The actors use `as const`; tsc passes.

**Consequence.** Nothing else.
