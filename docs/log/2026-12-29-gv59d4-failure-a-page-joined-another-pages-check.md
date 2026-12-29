---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/stepped-audit.ts
  - packages/server/test/stepped-audit.test.ts
supersedes: none
---

**What.** A page that asked for the chain's check went on with one that another page had begun.

**Why.** One check was kept for each log and key. An entry edited after the first page's check had passed it, and before the second page was opened, was told to the second as consistent.

**Result.** Each check has an id that only its own page gives back. A request without one, or with one not known, begins afresh, and so does Refresh. While it runs, what is shown of the check before is said to be the old one's. The events are counted in steps too, so the last step keeps to its time; an erasure meanwhile has them read again.

**Consequence.** A log keeps 16 checks at most, each for 30 seconds without a request.
