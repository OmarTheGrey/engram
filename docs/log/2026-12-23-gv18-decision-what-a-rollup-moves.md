---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/rollup.ts
  - packages/core/test/property/rollup.test.ts
supersedes: none
---

**What.** A rollup moves a read only when its reason is one the read path wrote and names nothing beyond counts, a guard's mark and a narrowing (`namesMore`). Exports, scope listings, older formats, and reads naming a validity time, a by-id target or an agent's act stay live.

**Why.** The review recommended keeping reads with a validity time or by-id target, exports and listings. Testing "the read path's reason parses" covers exports, listings and any format added later in one rule. The agent's clause is added because the notices read it. The other way, a stub keeping the reason plus a mark, would touch every parser and save little. Under the lead's delegation of 2026-12-03.

**Result.** Each event's reason facts, the dogfood report, Knowledge lineage and subject access report agree with a log never cut, on both backends.

**Consequence.** A read naming more stays live and saves nothing.
