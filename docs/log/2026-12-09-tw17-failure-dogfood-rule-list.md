---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW17
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/dogfood.ts
  - packages/core/test/unit/dogfood-report.test.ts
supersedes: none
---

**What.** The whole-project run of the touched packages failed one test of 9,142: the dogfood report's fixed list of rule ids lacked the responder's two.

**Why.** Card E9.5's review (E95-12) holds every `engram/` rule id core names to the report's list, so a new id must join it; the card's own files did not name `packages/core/src/dogfood.ts`.

**Result.** `engram/twin/answer/unknown` and `engram/twin/answer/held` joined the list; the file's 60 tests pass. A dogfood report now counts a refused answer under its own rule rather than as other.

**Consequence.** `dogfood.ts` is code the pilots' report reads; it is named in the change entry's edited files.
