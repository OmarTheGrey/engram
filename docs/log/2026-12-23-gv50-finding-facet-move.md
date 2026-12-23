---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/withheld.ts
  - packages/core/src/policy/withhold.ts
supersedes: none
---

**What.** Item 2 refuses a version that leaves a withheld item's scope, but a version that stays in the person scope and changes its content so that its facet changes still takes it out of a facet withhold, with no release.

**Why.** Item 2 judged the scope only, as the card asked; the facet is read from the content of each version.

**Result.** Not fixed here: out of the card's scope. It belongs with the write-path head finding (docs/log/2026-12-23-gv50-finding-write-path-head.md) as a follow-up: refuse, under `engram/withhold/widen`, a version of an item a facet withhold holds whose facet leaves that facet.

**Consequence.** A follow-up card on the withhold's write path.
