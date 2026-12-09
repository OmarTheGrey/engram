---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/disclosures.ts
  - docs/tasks/TW14.md
supersedes: none
---

**What.** The card's "every twin answer recorded by TW17" is left to card TW17, which is not built; the record's entry kind enum carries `answer`, and `twinAnswerEntries(events, owner)` is the named join point, giving no entry until TW17 records one.

**Why.** The round 2 builder addendum (outside the repository) says TW17 is not built and asks for the reads part whole and a clearly named extension point. An entry kind in the generated contract now means TW17 adds no schema change to the route.

**Result.** A unit test pins that the join gives nothing today; the card's Status line names the gap.

**Consequence.** Card TW17 fills `twinAnswerEntries` from its answer records (asker, cited read id, cited ids) and the surfaces show them through `entryHeadline`.
