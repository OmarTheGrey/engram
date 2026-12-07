---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: TW-ROUND1
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/tasks/TW8.md
  - docs/tasks/TW11.md
supersedes: none
---

**What.** On 2026-12-06 the lead said "Stop everything now and leave a clean slate for later resumption" while TW8, TW11, TW12 and TW13 were being built. Every agent was stopped and about forty leftover processes killed (test runs, row reruns, watchers). Uncommitted work was kept as local WIP commits, never stashed; a generated file half-written by an interrupted `make api` was restored from its commit. On 2026-12-07 each builder resumed from its branch, told what had been killed and kept.

**Why.** Nothing in flight could be lost, and a resumed builder had to know which reruns to repeat.

**Result.** All four resumed cleanly; each reran the registered rows its stop had cut and folded its WIP commit into a proper one.

**Consequence.** A stopped builder's driver scripts must be killed from their parent shell, or they respawn their children.
