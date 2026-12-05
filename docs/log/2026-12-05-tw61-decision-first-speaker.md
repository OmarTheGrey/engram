---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW61
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - docs/decisions/0004-provenance-and-source-trust.md
  - packages/core/test/unit/plane/noop-write-kind.test.ts
supersedes: docs/log/2026-12-05-tw61-decision-content-keeps-its-kind.md
---

**What.** Words are their first speaker's. A version records the less trusted of its writer's source and the kind of the first allowed version that held the same words, on the item or on an item its lineage names that the writer may read. Supersedes the first pass's rule, the least trusted kind ever recorded for the words.

**Why.** The review of the card showed the first rule let an agent demote the person's own fact for good with one no-op. The first speaker's kind keeps card TW5's counterexample `model` (the agent said it first) and gives the person her words back on her next save.

**Result.** Rejected again: refusing a delegated acceptance of an item whose history held model content. Kept: a less trusted writer still records its own kind for its version (card E2.15).

**Consequence.** ADR 0004's amendment restated; the read side (`origins.ts`) and the oracle follow.
