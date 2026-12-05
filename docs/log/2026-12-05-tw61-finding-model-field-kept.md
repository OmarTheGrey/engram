---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW61
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
supersedes: none
---

**What.** A write recorded at a kind that is not a model's can still carry a `model` field: `withPlaneProvenance` keeps the field the caller sent, so a person who rewrites her agent's item in her own words, sending the held provenance back, is recorded `user` with the agent's model named.

**Why.** Found while testing item 7 of the review; it predates card TW61 and is outside its rule.

**Result.** The floor itself is consistent: a floored version names the model only for a model or compaction kind (the first speaker's model, else the writer's) and keeps the writer's ref, tested in `content-floor.test.ts`.

**Consequence.** A follow-up for another card: drop the field when the recorded kind is not a model's, after checking that no registered byte moves.
