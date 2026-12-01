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

**What.** The failing test plants a store that returns each item's text with a trailing newline; a store whose list order alone differs is pinned as passing.

**Why.** The card asked that a planted adapter whose read order differs fail the check. It cannot: C2 to C4 rank what the store lists with core's pipeline, which scores each item alone and breaks ties by item id, so list order never reaches the model. A store that changes what it reads back, as one re-serialising its records might, is the defect the check exists for.

**Result.** The newline store fails the check, naming (ckpt_01, C2, seed 1, call 3), the first request after the read; C2, C3 and C4 differ at call 3, and C5 agrees throughout since it reads the plane's projection. The reversed store gives `identical: true`.

**Consequence.** A ranking change that read store order would fail the test.
