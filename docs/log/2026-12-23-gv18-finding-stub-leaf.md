---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/counterexamples/rollup-leaf.test.ts
  - packages/server/test/rollup-disclosure.test.ts
  - packages/core/src/log/chain.ts
supersedes: none
---

**What.** A rolled-up read's stub ended with its chain leaf, and the reader was shown that reason unchanged on every timeline (POST /events and the surfaces over it). The leaf hashes the read's original body, unsalted in process, which holds the out-of-reach count card RD2 never shows a reader.

**Why.** The reader had been shown all of its own read but that count, so hashing each guess of the count recovers it. The count is how many projected items lie beyond the reader's reach, not how many match its query: with seven of another person's items, three matching, the search found seven. The leaf also commits to the seq, which GV31's option removes.

**Result.** Recovered under every policy before the fix; the test now finds nothing; two logs differing only in that count show the same timeline.

**Consequence.** A reader is shown a stub without its leaf.
