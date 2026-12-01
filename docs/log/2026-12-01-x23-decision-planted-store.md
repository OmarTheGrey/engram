---
date: 2026-12-01
author: claude-agent
type: decision
card: X23
chapter: design
pillar: research
hypothesis: H4
evidence:
  - packages/runner/test/request-identity.test.ts
  - packages/core/src/plane/retrieve.ts
supersedes: none
---

**What.** The failing test plants a store that returns each item's text with a trailing newline. A store whose list order alone differs is pinned as passing.

**Why.** The card asked for a planted adapter whose read order differs to fail the check. It cannot: C2 to C4 rank what the store lists with core's pipeline, which scores each item on its own and breaks ties by item id. List order never reaches the model. A planted store that changes what it reads back, as a store re-serialising its records might, is the defect the check exists to catch.

**Result.** With the newline store, the check fails and names (ckpt_01, C2, seed 1, call 3), the first request after the read. C2, C3 and C4 differ at call 3; C5 agrees throughout, because it reads the plane's projection, not the store. The reversed-order store gives `identical: true`.

**Consequence.** The test also pins store order as a non-difference. A ranking change that read the order would fail it.
