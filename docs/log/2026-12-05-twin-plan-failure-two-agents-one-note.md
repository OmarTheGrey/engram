---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TWIN-PLAN
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/readings/litreview/2505.17479-twin-2k-500.md
supersedes: none
---

**What.** Two research agents working in one worktree wrote the same reading note, `2505.17479-twin-2k-500.md`, and the second replaced the first without warning.

**Why.** Each was told to check that a note did not exist before writing, and each checked before the other wrote. The first version was untracked, so git could not restore it.

**Result.** The first author, still running, merged its reading of the paper (Table 2 and Section 5) into the surviving note. Two further pairs of notes covered one source each under different names, and were merged afterwards by a tidying pass.

**Consequence.** Agents that write into one folder at the same time are given disjoint file names in their briefs, or their own worktrees.
