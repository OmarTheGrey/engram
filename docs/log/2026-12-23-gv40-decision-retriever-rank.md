---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV40
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/guard-candidates.test.ts
supersedes: none
---

**What.** Each proposed id is judged as `Plane.readById` judges it; admitted ids keep the retriever's order and score only `relevance`, 1 minus their rank among the admitted over their count, also the total. A repeated id counts once; an empty list is an empty context with its read event; an id that is not a UUIDv7 is refused before the log moves; the question is required and matched against nothing.

**Why.** By-id judging makes a hidden id, a withheld one and one reached through a grant that does not admit it answer as an unknown id (ADR 0047). A rank among the admitted alone lets no hidden id move a score (finding R5-1's rule). Confidence and recency in the total would leave the order unexplained. Chunk retrievers repeat ids.

**Result.** Scores decrease strictly with rank.

**Consequence.** Confidence and recency stay on the item, not the score.
