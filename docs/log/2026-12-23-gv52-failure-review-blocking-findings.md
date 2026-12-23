---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/log/chain.ts
  - packages/core/src/log/cut.ts
  - packages/core/test/unit/plane/guard-candidates.test.ts
  - packages/core/test/property/chain.test.ts
supersedes: none
---

**What.** The product-side review found two defects of this card, each confirmed by a probe. First, lower-casing a guard's candidates lost an item stored under an upper-case id, which `Id` allows and the plane keeps as given: `guard({candidates: [upper]})` answered "1 id proposed, 0 admitted" where the exact id had reached it before. Second, taking the sealed label's key out of the chain's general skeleton meant `engram log verify` no longer saw that key added to a stored event's item, weakening invariant 9.

**Why.** The first fix assumed the plane mints every id; the second put a segment's concern in the log's own skeleton.

**Result.** Failing tests first (an upper-case-stored item on both backends; a tamper case in chain.test.ts), then the fixes: candidates matched as stored in either case; the key taken out on a copy in the segment verifier alone.

**Consequence.** Segments still verify; the log sees the key.
