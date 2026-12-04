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
  - packages/core/src/no-bypass/computed.ts
  - packages/cli/test/hook-hook2.test.ts
  - packages/core/test/unit/no-bypass-hook2.test.ts
  - python -I scratchpad/hook2_mutants.py (each fix reverted alone, the two core test files run)
supersedes: none
---

**What.** Card E8.20's own probe `cat $(echo ~/.engram-ke)ys/signing-1.pem` passed the first fix pass, found by the new end-to-end test through the CLI hooks.

**Why.** The substitution's output and the literal after it form one segment.

**Result.** The path words are also read with each substitution's output unknown, and a segment only partly computed is a pattern for any name with its literal part. Reverting it fails its test.

**Consequence.** `$(x)keys` glued to a name ending in an anchor's tail is refused, a narrow cost.
