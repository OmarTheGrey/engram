---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - packages/server/test/guard-route.test.ts
supersedes: none
---

**What.** An `engram mcp` session that ended during a long pass over its store wrote `background adoption failed: database is not open` to its stderr.

**Why.** A stop waits five seconds for a running pass and then closes the log; the pass then met a closed log, and that was told as its failure.

**Result.** A pass the stop gave up on is counted and not told.

**Consequence.** A pass still cannot be cut short, so such a session may take five seconds to end.
