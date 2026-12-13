---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/guard.test.ts
supersedes: none
---

**What.** A test merged with card GV1 (#327) passed by chance: it expected `engram guard the --k 1` with no store to return the first item of `engram read the --store files`. The read ranks by the store's search; the guard with no store ranks by the plane's own match, where the four items tie and fall to the item id, random on each run. It passed only when the read's first item had the smallest id, about one run in four.

**Why.** The builder's and the reviewer's runs happened to pass or did not run that file whole. The follow-up's builder found it failing on unchanged `origin/post-dogfood`; the orchestrating session diagnosed it.

**Result.** The test compares the guard with `engram read` over a server with no store and a fixed clock; a second test states the difference.

**Consequence.** None beyond the fix.
