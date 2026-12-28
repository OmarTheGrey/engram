---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - packages/perf/test/world.ts
  - packages/perf/src/entry.ts
supersedes: none
---

**What.** A copy of a workspace at another path is not the same workspace to the plane.

**Why.** The tests copied the prepared world for each example that uses something up, and saw writes they had not asked for.

**Result.** The files store takes a record's id from where its folder is, so the first read of a copy retires every adopted note and adopts it again. A harness that copied its seeded store for each sample would have timed that adoption in every one. A receipt checked against a moved store is unchecked for the same reason. And a log's writer lease lets one server at a time write it, so two servers cannot be kept ready on one log.

**Consequence.** The tests put the world back in its own place, and part b must do the same.
