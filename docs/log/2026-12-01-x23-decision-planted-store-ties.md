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
supersedes: docs/log/2026-12-01-x23-decision-planted-store.md
---

**What.** The failing test plants a store that returns each item's text with a trailing newline. The order test now plants two stores that read every item back at one valid_from, one of them listing in reverse.

**Why.** The card asked that a store whose read order differs fail the check. It cannot, since core ranks by score and then by item id. The first order test never reached that tie-break, because every turn has its own valid_from (review finding F5).

**Result.** The newline store fails at (ckpt_01, C2, seed 1, call 3), while C5 agrees throughout. With the tied stores the test asserts that the read's candidates do tie and that `identical` is true. Removing the id tie-break from `rankForRead` fails it.

**Consequence.** A change to the ranking that let the store's order decide ties would fail the test.
