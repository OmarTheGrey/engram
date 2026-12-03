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
supersedes: none
---

**What.** A checkpoint store holding any live task not created abandon-on-restart is refused before anything is scheduled, not only a session task.

**Why.** Verification finding V2, closed by the orchestrating session's instruction: Pi Durable's built-in generation, tool and compaction tasks are always registered and the Harness holds pi-ai's providers, so a hand-edited store with a live generation task could run a model call outside the window and the ledger once scheduling starts. The runner never creates one.

**Result.** A planted `pi.generation` task is refused ("holds an unfinished pi.generation task ... that would resume past the spend checks") with 0 provider calls and no row; the mutant that checks session tasks only fails that test.

**Consequence.** ADR 0056 decision 5 names it.
