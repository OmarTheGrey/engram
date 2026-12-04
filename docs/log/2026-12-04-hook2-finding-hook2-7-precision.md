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
  - packages/core/test/unit/no-bypass-hook2-precision.test.ts
  - packages/core/test/unit/no-bypass-hook2.test.ts
  - python -I scratchpad/hook2_mutants.py (each fix reverted alone, the two core test files run)
supersedes: none
---

**What.** Review finding HOOK2-7: the first draft refused any decoder whose output was piped, every computed eval and every programmatic decoder, so `eval "$(ssh-agent -s)"` and `echo $TOKEN | base64 -d | jq .` failed.

**Why.** Agents with no human to unblock them need ordinary commands to pass.

**Result.** Computed or decoded text is refused only where it becomes a command, a command name or a path; data-only sinks and literal emitters pass. The review's 173 commands are a test row each (`no-bypass-hook2-precision.test.ts`); every row ends at its verdict. Reverting the emitter fails 12 tests, the sinks 5.

**Consequence.** The first draft's fail-closed decision is superseded (`2026-12-04-hook2-decision-precision-rule.md`).
