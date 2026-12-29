---
date: 2026-12-29
author: claude-orchestrator
type: decision
card: GV70
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0014-no-bypass.md
  - packages/core/test/unit/no-bypass-ordinary.test.ts
supersedes: none
---

**What.** A spelling that cannot be resolved is refused for what it says, and otherwise passes: a volume with no letter is read as each drive that matters, a drive over an unknown folder by the path below it, a part that is computed as any name in its place.

**Why.** Refusing whatever cannot be resolved would refuse ordinary work, such as every command with an unknown variable.

**Result.** None of the 173 commands of HOOK2's table changed its verdict, nor did any in `no-bypass-ordinary.test.ts`, the review's among them. The first form did refuse some, which has an entry of its own.

**Consequence.** A path wholly in a value the check does not know, or that an operator leaves unknown, stays out of reach, and ADR 0014 says so.
