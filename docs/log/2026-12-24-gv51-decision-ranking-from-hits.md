---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/text-index.ts
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/index-rank.test.ts
supersedes: none
---

**What.** An indexed candidate's total is `1/n` added once per hit from 0, then confidence, then recency: the additions `Object.values(...).reduce` made over its components. Hits come from the fetch, or from the plane's own match for a granted or sealed item. The components are built for the shown items only.

**Why.** The fetch's distinct-word count equals the matched words of the content as the projection holds it, since the index is written in the append's transaction from the same tokeniser; a hand-edited index would differ, as it already changes the fetch's order and cut. No term key is integer-like, so object key order is insertion order.

**Result.** 2,000 generated items equal with `Object.is`; the generated guard test (sealed, granted, expired and review items, fetch limits above and below the cap) equals the pre-card formulation on both backends, and passes on the base sources too. `text-index.golden.json` unchanged.

**Consequence.** None for registered runs, which never set the index pipeline.
