---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/leakage.test.ts
  - packages/core/test/property/cedar.test.ts
  - docs/tasks/GV54.md
supersedes: docs/log/2026-12-26-gv34-measurement-leakage-answered.md
---

**What.** This card merged on the lead's word before every suite had run on its stacked tree. Run on it: core, 4 of 6,831 failed; the 21 test files the card changes, 393 of 397 passed, the four over their limits (the denied-id test, three of noninterference). Not run on it: the rest of server, cli, mcp, the other packages, make test-e2e, make test-invariants, the research tests and most runner fixtures.

**Why.** The round had taken too long on a loaded machine.

**Result.** Core's four: guard-deadline and guard-harness, which card GV57 mends; rows-after-failure, which then passed alone; and one test of cedar.test.ts over 30 s, which missed it alone too. No limit was raised.

**Consequence.** The whole suites run once on the merged head. The leakage entry this one supersedes counted 9,962 probes before the stack; its measurement entry now is gv34-measurement-leakage-stacked.
