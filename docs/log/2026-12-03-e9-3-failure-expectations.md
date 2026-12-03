---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.3
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/knowledge.test.ts
  - packages/server/test/knowledge.test.ts
  - packages/ui/test/knowledge.test.ts
supersedes: none
---

**What.** Three first expectations were wrong: an item order, a kind and a version list.

**Why.** Items are ordered by valid_from then id; a writer acting as user records kind user; a held candidate's version is withheld by visibleEvents.

**Result.** Each was corrected to what the code rightly answers; no code changed for them.

**Consequence.** None.
