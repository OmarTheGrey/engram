---
date: 2026-12-04
author: claude-orchestrator
type: change
card: DOGFOOD-RB
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/dogfood-runbook.md
  - docs/dogfood.md
supersedes: none
---

**What.** `docs/dogfood-runbook.md`, the twin and Knowledge dogfoods as steps in order: day 0 setup, the daily and weekly acts, a day 7 check, the day 14 reports, undoing the setup, what goes wrong, and the collector's steps. `docs/dogfood.md` stays the reference and points to it.

**Why.** The procedure was written before `engram mcp install` and `engram hook install`, and spread one run over a long reference. Asked for on 2026-12-04.

**Result.** Every command was rehearsed on a scratch home, on main as of #242: install, the hook check, an agent's write and read over MCP, a grant added, read through and removed, the Knowledge writes, refusals and asks, and both reports at zero violations. The rehearsal found the installer bug of `2026-12-04-e8-19-failure-served-install-entry.md`, fixed in #242. A review's findings were fixed; the choices are logged apart.

**Consequence.** Members start from one page; Gate D's dogfood waits only on them.
