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
  - packages/core/src/no-bypass/shell.ts
  - packages/core/test/unit/no-bypass-hook2.test.ts
  - python -I scratchpad/hook2_mutants.py (each fix reverted alone, the two core test files run)
supersedes: none
---

**What.** Review finding HOOK2-3: `$'\x2e'engram-keys`, `$"ram"` and a posix `\e` reached a key folder, and shell.ts claimed `$'...'` was decoded when only the store-name check did so.

**Why.** The path check tokenised before decoding, so `$'` lost its meaning.

**Result.** The command is also read through `decodeShellQuoting` (exported from shell.ts, its header now true) and, for posix, with `\X` as X. Eight probes are refused; making the decoder a no-op fails 6 tests, dropping the backslash reading 2.

**Consequence.** `cat memory\a.md` under bash off Windows still names `memorya.md`, as before.
