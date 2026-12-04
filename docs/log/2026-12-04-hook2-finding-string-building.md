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

**What.** The review found `$k = '.engram-k' + 'eys'; gc ~\$k\x` and `gc ("~\.engram-k","eys\x" -join '')` reaching a key folder.

**Why.** PowerShell joins string literals before the path is read.

**Result.** The command is also read with adjacent literals joined (`'a' + 'b'`, `(...) -join ''`), assignment values included. Three probes are refused; removing the reading fails 3 tests.

**Consequence.** A string built from variables or calls stays out of reach.
