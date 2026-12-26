---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/doctor.test.ts
  - packages/cli/test/setup.test.ts
  - docs/tasks/GV59.md
supersedes: none
---

**What.** `doctor.test.ts` never passed whole and alone on this card's rebased tree: three tests, then others, met its 30-second limit.

**Why.** This card adds a check to `doctor.ts`, so load was not assumed.

**Result.** The 17 tests concerned, by name, limits unchanged, two workers, base and this tree in turn, twice, at 91 to 99 per cent processor load. Failed, always on the limit: base 2 then 1, this tree 2 then 0. Summed times: base 327 and 203 seconds, this tree 291 and 192. All four runs start the same processes (368 of git among them). So the slowness is the machine and the command line's start. `setup.test.ts`, whose 15-second bound was missed at 16.7 and 17.0 seconds, passed whole in the priority lane.

**Consequence.** Card GV59.
