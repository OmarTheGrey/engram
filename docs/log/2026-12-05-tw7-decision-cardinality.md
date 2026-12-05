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
  - packages/core/test/unit/twin/slot-proposal.test.ts
supersedes: none
---

**What.** Whether a key holds one fact or a list is data in core, per facet with per-key overrides: identity, preferences, tone and employment single-valued; expertise, projects, people, decisions and boundaries lists; `people.manager` and `boundaries.off_hours` single, `tone.phrases` a list. Decided by the orchestrating session.

**Why.** A preference changes; a skill accumulates. Collapsing a list would close a skill when another is learned.

**Result.** `FACET_CARDINALITY`, `KEY_CARDINALITY`, `cardinalityOf`. A list keeps every value open; a new one closes only the facts `replaces` names. A single-valued slot is replaced whole whatever is named.

**Consequence.** An unknown key takes its facet's default; a card may add overrides as data.
