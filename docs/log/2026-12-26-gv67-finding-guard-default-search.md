---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV67
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV67.md
  - packages/adapters/src/files/index.ts
  - packages/cli/src/gateway.ts
supersedes: none
---

**What.** With a files store and no flag, a guard asked a whole sentence returns nothing to someone who may read the memory it asks about.

**Why.** The folder's own search asks for every word of the question, "what" and "is" among them. Round 6's closing walk through the merged product asked one such question; the tests ask with the memory's words.

**Result.** `--retrieval index` returned the memory to the team's member and nothing to an outsider, in the same walk; so did `engram gateway`, which always uses the index. Nothing was released that should not be.

**Consequence.** Card GV67 makes the index the default of the product's surfaces and of no registered condition, after card GV59's baseline. Until then a server on a files store is started with `--retrieval index`.
