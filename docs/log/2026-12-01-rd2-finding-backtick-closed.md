---
date: 2026-12-01
author: claude-agent
type: finding
card: RD2
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - docs/log/2026-11-28-e8-17-review-escape-path-check.md
  - packages/core/src/no-bypass.ts
  - packages/core/test/unit/no-bypass.test.ts
supersedes: none
---

**What.** The sixth gap, PowerShell's backtick in a path word, was already closed on main: card E8.17's review made core's shell check read a command with backticks and carets removed, under every flavour.

**Why.** Its finding entry stays in the log; the review entry that supersedes it was not named in the task.

**Result.** `shellBypass` blocks ``Get-Content mem`ory\a.md`` under the POSIX and PowerShell readings on this machine, and `no-bypass.test.ts` pins the spelling (lines 91 to 94). No change made.

**Consequence.** Nothing for this card; the backlog needs no row.
