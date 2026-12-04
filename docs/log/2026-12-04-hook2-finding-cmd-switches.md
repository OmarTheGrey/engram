---
date: 2026-12-04
author: claude-agent
type: finding
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass.ts
  - packages/core/test/unit/no-bypass.test.ts
  - python -I scratchpad/hook2_mutants.py (each fix reverted alone, the two core test files run)
supersedes: none
---

**What.** `cmd /c dir /s` and `cmd /c del /s *.tmp` were refused on Windows: `/c` read as the Git Bash drive C:, walked.

**Why.** shellDrivePath maps `/c` on Windows; after a cmd program it is a switch.

**Result.** After one of cmd's programs a single-segment `/x` word of one to four letters is a switch. Tested on Windows with the real path module (`no-bypass.test.ts`); removing the filter fails 2 tests there. `grep -r PRIVATE /c` is still a walk over C:.

**Consequence.** Linux reads no drive path, so nothing changes there.
