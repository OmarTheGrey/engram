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

**What.** Review finding HOOK2-4: `printf 'cat ~/.%s/x' engram-keys | sh` passed: a format string built the command a shell then read from stdin.

**Why.** Only decoders were treated as computed text.

**Result.** A shell or interpreter reading its program from stdin must be fed one literal `echo` (or a quoted PowerShell literal); anything else is refused. Five probes are refused; removing the rule fails 5 tests. `echo 'npm test' | sh` passes and its words are judged.

**Consequence.** `cat setup.sh | bash` and `curl ... | sh` are refused too, a pinned cost.
