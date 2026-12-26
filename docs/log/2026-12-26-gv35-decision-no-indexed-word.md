---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/text-index.ts
  - packages/core/src/plane/explain-absent.ts
supersedes: docs/log/2026-12-23-gv5-decision-fetch.md
---

**What.** On the text index, a question of common words or symbols alone offers no candidate: nothing returned, whole, one read event, nothing of the reach read. The rest of card GV5's entry stands: the index serves Plane.guard alone, the fetch ranks by question words held and stops at 1,000 (`retrieval.fetch` overrides it), and an item withheld from the asker is dropped and the fetch refilled.

**Why.** Since card GV35 a guard is asked whole prompts nobody chose to ask. In core every surface gets the rule; the kit and the middleware cannot know a server's retrieval. Rejected: a skip in pi alone, which leaves the other callers open.

**Result.** The simulator, explain-absent and memory_guard agree with it, each tested. Plane.read, a guard without the index and one over candidates are unchanged.

**Consequence.** An agent wanting everything in reach reads without a query.
