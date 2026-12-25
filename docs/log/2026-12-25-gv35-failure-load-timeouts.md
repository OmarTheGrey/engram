---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - scripts/test/check-claims.test.ts
  - scripts/test/fixtures-ci.test.ts
supersedes: none
---

**What.** In the whole scripts project, two tests failed: check-claims.test.ts timed out at 30 seconds, and fixtures-ci.test.ts's lint-docs subprocess answered an empty stderr.

**Why.** Machine load: other agents ran their suites at the same time; neither file touches what this card changed.

**Result.** Both files alone: 93 passed, exit 0.

**Consequence.** None.
