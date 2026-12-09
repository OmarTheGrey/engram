---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW15
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/tag/src/twin.ts
  - packages/tag/test/twin-answer.test.ts
supersedes: none
---

**What.** Review finding 1: a reply whose prose cited nothing inline but whose `citations` array named an evidence id rendered as an answer, every sentence marked as inference and the id listed under Sources.

**Why.** The renderer took the union of inline citations and the array, so the array alone passed the refusal check.

**Result.** The array counts for nothing by itself now: sources and the stamp's `cited_item_ids` come from inline citations, and an array-only reply is the refusal (`packages/tag/test/twin-answer.test.ts`, "an answer block with no cited id renders as the refusal").

**Consequence.** Card TW17's `checkCitations` should read the same way: the prose cites, the list summarises.
