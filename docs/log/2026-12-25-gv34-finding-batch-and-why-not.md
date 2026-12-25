---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/audience.test.ts
  - packages/core/src/plane/explain-absent.ts
supersedes: none
---

**What.** Two points met on resuming the build. No test covered card GV6's batch with an audience, where one asker's guards with different audiences are decided on one snapshot; the code already carried each guard's own audience, and a test now holds it: four guards, one batch, four answers. And `explain-absent`, asked of a guard (card GV7), takes no audience: it explains the guard the asker would get alone, so an item only the audience excluded is reported as returned.

**Why.** Mixing two audiences in a batch would leak an item to a listener not cleared for it, so it needs a test of its own. The why-not's request is not in this card's files.

**Result.** The batch test passes without a source change. The why-not is unchanged.

**Consequence.** A follow-up card may give the why-not an audience, answered to an asker who may already read the item.
