---
date: 2026-12-03
author: claude-agent
type: decision
card: RN2
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/decisions/XXXX-durable-runner-tasks-and-record-of-truth.md
  - packages/runner/test/durable.test.ts
supersedes: none
---

**What.** A resume trusts results.jsonl (card RV1's journal) first and the checkpoints only for sessions it does not hold.

**Why.** Two records of finished sessions can disagree after a crash: a task may have committed while its row was not yet written. One must win.

**Result.** Rows are written to the journal in config order. A written session is never asked of the checkpoints; an unwritten one is taken from its completed task's outcome, rerun if its task is unfinished, and run afresh if its task failed or none exists. The test that cuts results.jsonl back to one row after a whole durable run resumes with 2 sessions from checkpoints, 0 run and 0 cache reads, and writes the default runner's bytes.

**Consequence.** ADR XXXX, decision 3. The durable runner writes no result file the default runner does not.
