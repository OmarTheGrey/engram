---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW61
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/noop-write-kind.test.ts
  - packages/core/src/plane/write.ts
supersedes: none
---

**What.** The review found a second route: Dana writes her agent's exact words as a new id whose lineage names the agent's item, and it was recorded `user` and exported `provided`; only the grant was refused (card E2.15 follows lineage for grants).

**Why.** The first floor read only the item's own versions, though the plane knows the lineage.

**Result.** The floor now reads the items a lineage names, transitively, where the writer may read them: the copy is `model`, guessed and inferred. A new id with no lineage remains outside what the plane can know, stated as a limit in the card, ADR 0004's amendment and `docs/dogfood.md`.

**Consequence.** None beyond the rule.
