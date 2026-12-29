---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/hook-guard.ts
  - packages/cli/src/hook-run.ts
  - docs/decisions/0075-the-built-form-and-the-hooks-short-path.md
supersedes: none
---

**What.** A blocked call takes about six times what Node alone takes to start, and its slowest runs wait for the disk.

**Why.** Its budget is half a second at the most, and its 95th percentile lay near that.

**Result.** Two starts of Node are a third of it, and loading and opening the plane most of the rest. The one commit is short on an idle disk and was 0.4 s of 1 s in a profiled run on a busy one. The watch now answers when the record is said, not when that process has ended, and the process loads no other command's names: about one part in twenty less at the median over 70 alternated runs.

**Consequence.** A commit that does not wait would weaken durability, which the card forbids. On a slow machine or a busy disk a blocked call is over half a second.
