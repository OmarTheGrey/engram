---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV8
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/property/timing-parity.test.ts
  - packages/core/bench/count.ts
supersedes: none
---

**What.** The property counts statements, rows, prepares and transactions with the bench's counting handle (count.ts), and bodies parsed and hashes computed by wrapping core's `parseItem` and `strictContentHash` with vitest's module mock, around the real functions.

**Why.** The card asks for bodies parsed and hashes computed; counters inside core would put test state on the read path. A module mock wraps every importer's binding in the test's graph, so core is unchanged and the counts are exact.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Consequence.** The route property counts the log handle's statements and rows and the store's calls; core's CPU work at the route is the core property's.
