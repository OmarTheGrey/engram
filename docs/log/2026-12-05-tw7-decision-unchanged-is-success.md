---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW7
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/test/unit/twin/slots-review.test.ts
  - packages/cli/src/commands.ts
  - packages/mcp/src/agent/tools.ts
supersedes: docs/log/2026-12-05-tw7-decision-slot-and-values.md
---

**What.** A slot is the owner, scope, facet and key compared exactly. A value the slot already holds is `unchanged`: nothing written, no event, a success (CLI exit 0, MCP no error, not a denial in the dogfood report), with a message naming the fact that fits the case: the person's own fact, a guess (card TW8's confirmation), or anyone's. For the person, a value equal to an open guess but for case, spacing and punctuation is unchanged too. Decided by the orchestrating session.

**Why.** The first form recorded an unchanged value as a deny and told the person to "make a guess your own" even of her own fact; card TW9's interview reports unchanged as a success with no event, and the two now agree.

**Result.** `FactWritten.event` is nullable and `message` is new.

**Consequence.** Card TW9's re-answer calls `writeFact`.
