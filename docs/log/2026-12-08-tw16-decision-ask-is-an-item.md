---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW16
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/ask.ts
  - packages/core/src/plane/ask-mark.ts
  - docs/decisions/0053-approval-queue-as-a-projection.md
supersedes: none
---

**What.** A question asked of a person is a candidate of kind `external` in the person's scope, owned by the person, its provenance naming the asker, opened by one `write` under `engram/ask/open` through its own path, and kept in the log alone: `store_ref` null, nothing written to the store.

**Why.** The card's reading of ADR 0053: an item is the only carrier needing no schema change. The store was left out because another person's words in a person's memory folder reach the person's harness unscreened; adoption retracts only items its store vacated, so a log-only item is safe from it.

**Result.** The gate is `askRefusal`, pure over the policy, the question and the asker's open questions. The retired-content rule and consent opt-outs are not asked: each would tell the asker something of the person's scope.

**Consequence.** One event per ask, in one transaction under the log's lock.
