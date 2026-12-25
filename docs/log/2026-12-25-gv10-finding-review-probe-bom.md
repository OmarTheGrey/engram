---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/policy/clearance.test.ts
supersedes: none
---

**What.** The second review's first probe script began with a byte order mark, which broke its opening `cd`, so one test pass ran from the main checkout's `packages/core` instead of the card's worktree.

**Why.** A Windows editor or PowerShell write that adds a BOM; bash reads it as part of the first command's name.

**Result.** The run was read only; `git status` in the main checkout stayed clean. The review's probes, rerun in the worktree, all passed (snapshot reuse across purposes, relabelling, an owner's own uncleared item on the index, explain-absent with a purpose, version-1 defaults).

**Consequence.** Scripts for this machine are written by the file tools, without a BOM, and start by checking their `cd`.
