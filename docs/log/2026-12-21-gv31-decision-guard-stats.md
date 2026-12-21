---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV31
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** Card GV23's `POST /guard/stats`, merged during this pass, is declared `refused` for every request (kind `whole-log`, field `**`, GV23's own entry text as its reason): under the option it answers 400 to every caller, naming where the operator reads it instead (a server without the option, or the decision export).

**Why.** Its whole answer counts every asker's guards since start, bucketed but per guard by polling. GV23 trusts a stats reader as a reader of the export; the option promises an asker nothing of others, and a kept entry would need a constraint for each histogram, which would only restate that it varies. A refused actor's constant 403 is already noninterferent.

**Result.** The selector test failed on GV23's three new handler settings until each was mapped; a plant serving the statistics under the option was caught on 112 fields.

**Consequence.** `engram guard stats` needs a server without the option.
