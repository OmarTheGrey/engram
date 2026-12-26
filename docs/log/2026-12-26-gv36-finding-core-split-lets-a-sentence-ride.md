---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV36
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/twin/citations.ts
  - packages/gateway/src/strict.ts
  - packages/gateway/test/strict.test.ts
supersedes: none
---

**What.** Core's citation check reads `A. [id] B.` as one sentence, so B, which cites nothing, passes on A's citation.

**Why.** Its split never breaks before a citation, so that a citation after a full stop stays with its sentence.

**Result.** The gateway splits after such a citation, and puts each piece through core's check; a property over 2,000 generated replies finds no uncited word shown. Core's own check, which `POST /twin/answer` uses, is unchanged.

**Consequence.** Card GV16, which generalises that check to a team, should take the finer split.
