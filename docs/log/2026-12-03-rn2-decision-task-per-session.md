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
  - packages/runner/src/durable/run.ts
supersedes: none
---

**What.** Each (item, condition, store, seed) session is one Pi Durable task of kind `engram.runner.session`, not one task per run with a phase per session.

**Why.** Card RN2 left the task shape open. One task per run would checkpoint between sessions but run them one after another, and a phase per session makes the task's state grow with the run.

**Result.** A session's phase calls `sessionRunner` (the default runner's own code, moved out of `runConfig`) and commits the row as its outcome; a session-scoped document maps each session to its task and records the run's fingerprint. Independent tasks give parallelism for free, and a crash costs only the sessions in flight, which rerun from the cassettes.

**Consequence.** ADR XXXX, decision 1. A later benchmark reuses the shape with its own session function.
