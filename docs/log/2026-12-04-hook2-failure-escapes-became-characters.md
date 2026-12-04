---
date: 2026-12-04
author: claude-agent
type: failure
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass/computed.ts
supersedes: none
---

**What.** The file writer turned the `\uE000`, `\uE100` and `\u00a0` escapes in new source into the characters themselves.

**Why.** Escape sequences in written content were decoded on the way to disk; the readable-text check's range then held raw characters and a private-use character stood invisible in the source.

**Result.** Found by a scan for non-ASCII lines; rewritten as escapes by a script that builds them from `chr(92)`, and the scan shows none left.

**Consequence.** New sources are scanned for non-ASCII before commit.
