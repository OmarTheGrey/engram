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
  - packages/core/test/unit/no-bypass-hook2.test.ts
  - python -I scratchpad/hook2_mutants.py (each fix reverted alone, the two core test files run)
supersedes: none
---

**What.** Review finding HOOK2-2: `${a[0]}` and `${!H}` were read as the plain variable, the word of `${x:-v}`, `${x:=v}` and `${x:+v}` was ignored, and cmd's `%NAME:...%` was missed.

**Why.** Each spelling names a value the first draft never considered.

**Result.** A subscript is unknown or one of the array's assigned elements, an indirection is unknown, a default or alternative word is a variant, and `%NAME:~0%` is NAME. Reverting the defaults or the subscripts each fails one test of seven probes.

**Consequence.** Array elements assigned in the command are variants too, which the property test needed (a globbed element).
