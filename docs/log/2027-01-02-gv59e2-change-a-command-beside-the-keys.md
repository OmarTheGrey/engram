---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tui/runner.ts
  - packages/cli/src/tui/run-worker.ts
  - packages/cli/test/tui/beside.test.ts
supersedes: none
---

**What.** In the terminal interface each command runs on a thread of its own. Esc leaves a running one, as the design had promised since E8.15b; its late answer is said in the hints row and replaces nothing. The busy line comes after 200 ms, was 300, and says how far a long command is.

**Why.** A SQLite call holds the thread it is made on, so for the length of a read no key was read and nothing was drawn.

**Result.** Over a write on the thread the interface's loop turned more than 20 times; each command answers as it does in place. That keys act meanwhile held only after the review (its failure entry). A follow poll that came back after a reload no longer adds its events twice.

**Consequence.** One more thread, idle between commands, about 60 MB once loaded.
