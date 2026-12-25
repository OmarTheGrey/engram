---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/reach.test.ts
  - packages/cli/test/review-verification.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
  - packages/core/test/property/cedar.test.ts
  - packages/core/test/unit/twin/temporal.test.ts
supersedes: none
---

**What.** In the fix pass's whole-project runs, five tests failed on time alone: the TUI palette test and the doctor secret test (cli), the secrets admission test, the generated Cedar policies property and the 5,000-name index (core, 5,052 ms against 5,000).

**Why.** Machine load: other agents ran beside these runs.

**Result.** Each file passes alone (cli 68 passed; core 323 passed).

**Consequence.** None for the card.
