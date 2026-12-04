---
date: 2026-12-04
author: claude-agent
type: finding
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass/computed.ts
  - packages/core/src/no-bypass.ts
  - packages/core/test/unit/no-bypass-hook2.test.ts
  - python -I scratchpad/hook2_mutants.py (each fix reverted alone, the two core test files run)
supersedes: none
---

**What.** Review finding HOOK2-5: `ln -s ~ h && cat h/.engram-keys/x` passed: the link's target held the key folder, and its later path named only `h`.

**Why.** A link made in the command redirects every later path through it.

**Result.** A command that makes a link (`ln`, `mklink`, `New-Item -ItemType SymbolicLink|Junction|HardLink`) has its words judged as walked, so a link to a folder holding a protected path outside the project is a hit. Seven probes are refused, a link inside the project passes; disabling it fails 5 tests.

**Consequence.** A link that already exists is followed through its real path (tested with a junction on Windows); one a program run by name makes within the command stays out of reach, stated in ADR 0014.
