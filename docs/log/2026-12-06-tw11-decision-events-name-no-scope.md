---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW11
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/withhold.ts
  - packages/core/src/visible.ts
supersedes: none
---

**What.** Every withhold, release, pause and resume event names no item and no scope, so the timeline shows it only to its maker: the person, and the person's agent under the person's id.

**Why.** Card TW40's consent events name the person scope, which shows them to every member of it. A withhold is about keeping something from others, the scope's other members included (card TW5's HR is such a member); an event they could see would tell them something is held back.

**Result.** The acceptance test shows Dana her withhold event and shows Sam and Hana (a member of Dana's scope) none. A refusal for another person's item or row names no scope either and reads as one for an unknown id.

**Consequence.** Differs from card TW40 on purpose; ADR 0069, decision 6, says why.
