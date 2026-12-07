---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW8
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/property/invariants.test.ts
  - packages/core/test/unit/dogfood-report.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
supersedes: none
---

**What.** The first gate run of the core, server, MCP, view and scripts projects after the rebase failed three tests: the Plane surface's leak check ("a new Plane method must be classified here"), the dogfood report's rule list ("every engram/ rule id core names is on the list"), and the secrets screen's timed admission of hand rule 1.

**Why.** The first two were this card's own gaps: `confirm` and `checkConfirm` were not yet classified, and the six `engram/confirm/` rules were not on `ENGRAM_RULES`. The third is a timing test that ran while other cards' suites loaded the machine (sixteen worker processes); it passes alone.

**Result.** The surface check now calls both methods as an outsider (refused as for an unknown id, no item, no scope); the rules are listed; the three files pass together, 324 tests.

**Consequence.** None beyond the fixes.
