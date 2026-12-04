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

**What.** The review asked that `BypassCheck.vars` add variants and never replace a default, and refuse HOME, USERPROFILE and PWD.

**Why.** A caller's value replacing the home folder would blind the check to the real one.

**Result.** Values are added beside the defaults; naming HOME, USERPROFILE or PWD throws a TypeError. Removing the refusal fails its test.

**Consequence.** No caller passes vars today; the hooks fail closed on a throw.
