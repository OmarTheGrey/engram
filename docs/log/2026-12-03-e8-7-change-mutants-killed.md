---
date: 2026-12-03
author: claude-agent
type: change
card: E8.7
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/findings-review.test.ts
  - packages/core/src/plane/findings.ts
supersedes: none
---

**What.** Tests for the branches the review's mutation sweep found untested: a ref naming an item in another's person scope or past its ttl keeps the hash; grant narrowing on the listed item and lineage narrowing on the answer; the session entry id; the version stored under the adapter's ref.

**Why.** Review finding E8.7-5.

**Result.** A sweep of 11 mutants over the fixed module: 10 killed, each by the test named for it. The eleventh, dropping `store_ref: null`, was equivalent (the write path never trusts a caller's ref), so the line was removed rather than kept untested.

**Consequence.** Nothing else.
