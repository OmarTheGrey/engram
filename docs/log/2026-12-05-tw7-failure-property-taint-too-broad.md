---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW7
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/slots.test.ts
supersedes: none
---

**What.** The property's third check first held every allowed fact write to a lineage free of untrusted items, and failed on two writes by the agent.

**Why.** An agent's update proposal names what it would replace in its lineage, here the agent's own earlier guess; the card asks only that a person's fact never names an untrusted predecessor.

**Result.** The check now skips items whose own kind is model, compaction or external, which carry no grant whatever their lineage. Mutating the person's lineage to name an untrusted predecessor still fails it at once (seed and path printed by fast-check).

**Consequence.** None beyond the test's wording, fixed before the acceptance commit.
