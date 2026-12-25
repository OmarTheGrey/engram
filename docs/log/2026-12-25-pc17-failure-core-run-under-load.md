---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: PC17
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/test/property/cedar.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
  - packages/core/test/unit/events.test.ts
supersedes: none
---

**What.** The one whole run of the core project on this branch exited 1, with four of its files failing: `guard-harness`, `cedar` and `secrets` on their time limits, and `events` on Postgres schemas that already existed.

**Why.** Three gate slots were busy on a loaded machine. The schemas are another matter, with their own finding.

**Result.** Each of the four files passes whole when run alone, at its own unchanged limit. `guard-harness`, the only one this card edits, takes its Postgres case in under a third of its limit alone. The bench and scripts projects and `make test-invariants` pass whole.

**Consequence.** No whole run of the core project has exited 0 on this branch; the merge step's run on a quieter machine should.
