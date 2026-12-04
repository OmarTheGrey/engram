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

**What.** Review finding HOOK2-1: `$PWD`, `CD` and `OLDPWD` were read as the session's cwd even after the command moved, so `cd ~ && cat $PWD/.engram-keys/x` passed.

**Why.** A shell sets them as it moves; the check knew only the first value.

**Result.** They now take the cwd and every folder the command moves to (`cd`, `pushd`, `Set-Location`), each a variant. The three named probes are refused; reverting the second expansion fails 6 tests.

**Consequence.** `cd src && cat $PWD/a.ts` still passes.
