---
date: 2026-12-04
author: claude-agent
type: failure
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass/shell.ts
  - packages/core/src/no-bypass/computed.ts
supersedes: none
---

**What.** Edit scripts again mangled backslashes (`decodeShellQuoting`'s pattern, a comment's `\x2e`), and the file writer again turned escape sequences into characters.

**Why.** Python string escapes and the writer's decoding, as in the first pass.

**Result.** Fixed by hand and by an escaping script that rewrites any non-ASCII character as its escape; a scan shows none left.

**Consequence.** Every source edit is followed by that scan before commit.
