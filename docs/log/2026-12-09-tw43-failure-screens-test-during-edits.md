---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW43
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/tui/screens.test.ts
supersedes: none
---

**What.** The CLI project's first whole run failed `screens.test.ts`: it compares `git status` before and after its capture, and `AGENTS.md` was being edited in the worktree while it ran.

**Why.** The test guards against the capture writing into the repository, so any edit in flight looks like one.

**Result.** The run was repeated with the worktree still, and passed.

**Consequence.** A gate that reads `git status` is run with no edits in flight.
