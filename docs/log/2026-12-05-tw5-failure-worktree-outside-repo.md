---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW5
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
supersedes: none
---

**What.** A git worktree of commit 01f70437 under the session's temporary folder could not run the delegation test.

**Why.** To print seed 31337's path on main before card TW61.

**Result.** vitest failed to load `@opentelemetry/exporter-trace-otlp-http` there ("Package import specifier #platform is not defined") and embedded Postgres did not start. The same worktree under `.claude/worktrees/` ran it; seed 31337 printed its path there.

**Consequence.** Worktrees for such reruns go under `.claude/worktrees/`.
