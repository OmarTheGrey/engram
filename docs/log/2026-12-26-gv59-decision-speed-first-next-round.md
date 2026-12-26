---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV59
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/tasks/GV59.md
  - packages/cli/src/main.ts
supersedes: none
---

**What.** Card GV59 is written and put first in the next round: everything Engram does, not only its start, listed by code, measured, given a budget and made as fast as it can be.

**Why.** The lead asked for it on 2026-12-26, preferably under half a second for everything. At about 92 per cent processor load `engram --help` took 6.3 to 8.0 seconds, loading 1,170 files, and the Claude Code hook 7.3 to 9.1, which an agent pays before every shell command.

**Result.** Six parts: the list, the baseline, process start, the work itself, the surfaces, and gates that keep it fast. No check, decision, durability default or time limit is given up for a number. Work that must read everything answers first within half a second and proves its rate.

**Consequence.** The figures above come from a loaded machine and are no baseline.
