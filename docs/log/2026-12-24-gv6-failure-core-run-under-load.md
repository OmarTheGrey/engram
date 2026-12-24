---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/test/bench/guard-harness.test.ts
  - scripts/test/core-determinism-rule.test.ts
supersedes: none
---

**What.** The full core run failed six files: guard-harness.test.ts (300 s timeout), cedar.test.ts and secrets.test.ts (30 s timeouts), temporal.test.ts (5,209 ms against a 5,000 ms bound), guard-plans.test.ts ("the server cancelled ANALYZE after 30000 ms") and delegation.test.ts on Postgres (generator 9, a step answered undefined). The scripts run failed core-determinism-rule.test.ts: it pins the Postgres transport's Date.now lines, which this card's header comments moved.

**Why.** The six were load: each passed alone straight after (30, 2, 23, 46, 254 and 33 tests), and the delegation counterexample's seed and path replayed green. The pinned lines were this card's: now 40, 47, 60 and 250, 268.

**Result.** The pinned lines updated; the rest counted as load.

**Consequence.** None for the code.