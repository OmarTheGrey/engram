---
date: 2026-12-03
author: claude-agent
type: decision
card: RN2
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/decisions/0056-durable-runner-tasks-and-record-of-truth.md
  - packages/runner/src/durable/run.ts
  - packages/runner/test/durable.test.ts
supersedes: docs/log/2026-12-03-rn2-decision-width-and-limits.md
---

**What.** Session tasks are created `abandonOnRestart`, so a task a killed process left unfinished never runs its phase again; its session is run as a new task, through the window and its own spend check, one at a time under a limit.

**Why.** A reopen must start exactly the sessions the default runner would start from the same folder (RN2-1). Pi Durable 1.3.0 abort-marks such a task in its first scheduling pass, before any phase runs.

**Result.** With three planted tasks, and after an unlimited width-4 run killed with three sessions open, resumed live under a ceiling and under the cap, the durable runner makes the same calls and stops as the default runner (`durable.test.ts`). A store holding a task that could resume is refused.

**Consequence.** ADR 0056, decisions 1, 3 and 5 amended; AGENTS.md's line corrected.
