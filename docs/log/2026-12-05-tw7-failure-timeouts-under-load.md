---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW7
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/test/supersede.test.ts
  - packages/server/test/operator-key.test.ts
  - packages/cli/test/doctor.test.ts
  - packages/cli/test/doctor-review.test.ts
  - packages/cli/test/parity.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
supersedes: none
---

**What.** Whole-project vitest runs on branch tw7-keyed-slots, on a machine busy with other agents' runs, failed six tests in five files after the rebase onto 5316921f, and one timing test (`secrets.test.ts`, rule 38's admission) before it.

**Why.** Each hit its 30-second timeout or a timing ratio under load; none touches card TW7's code.

**Result.** Each file passes alone: the five together 122 passed and 2 skipped, `secrets.test.ts` with `dogfood-report.test.ts` 313 passed. The run's one real failure, card E9.5's fixed list of rule ids missing the keyed write's three, was fixed in `packages/core/src/dogfood.ts`.

**Consequence.** None.
