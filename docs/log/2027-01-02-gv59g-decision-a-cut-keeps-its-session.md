---
date: 2027-01-02
author: claude-orchestrator
type: decision
card: GV54
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/projection-verify.ts
  - packages/core/test/unit/log/cut-work.test.ts
supersedes: none
---

**What.** GV54 item 1. During a cut's work in this process alone, a statement is sent to Postgres for each page of items gone over. The limit on an idle transaction stays as it is.

**Why.** A cut holds the log's lock. The server counts a session that sends nothing as idle and ends it. Raising the limit for the cut, the other way, would let one that really stopped hold the lock that much longer.

**Result.** With a limit of 1.5 seconds, a rollup and a seal whose replay takes several times that both commit. One that stops for longer is ended, nothing is cut, and another handle writes at once. Without the statement the first of the two fails.

**Consequence.** One step that cannot be divided, compressing a file of at most 64 million characters, still has to end within the limit: under a second here, against thirty.
