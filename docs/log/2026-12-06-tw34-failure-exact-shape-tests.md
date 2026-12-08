---
date: 2026-12-06
author: claude-agent
type: failure
card: TW34
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/attestations.test.ts
  - packages/core/test/helpers/chain.ts
supersedes: none
---

**What.** Two things outside the new tests failed after the column landed: an exact-shape `toEqual` on an unattested entry, and the chain test helper's insert, which typechecking refused for an `act` that may be `undefined`.

**Why.** The projection's entry gained a key; the helper passed an optional value where the database takes text or null.

**Result.** The entry's expectation names `act: null`. The helper writes the seven columns it always wrote when no `act` is given, so a log before migration 11 still takes rows, and the eight with `act` otherwise.

**Consequence.** A new attestation field updates the exact-shape tests in the same commit.
