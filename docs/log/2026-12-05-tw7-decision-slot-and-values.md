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
  - packages/core/src/twin/facets.ts
  - packages/core/test/unit/twin/slot-proposal.test.ts
supersedes: none
---

**What.** A slot is the owner, scope, facet and key compared exactly; two values are one statement when their strict content hashes agree (whitespace collapsed, case kept). Decided by the orchestrating session.

**Why.** The card asks whether the slot is normalised. Card TW6's record check already admits only lower-case keys of words joined by `_`, `-` or `.`, so case and spacing cannot split a key. For values, a change of case is something the person chose to write.

**Result.** A value the slot holds open at the new fact's start writes nothing (`engram/twin/slot/unchanged`), from the person or an agent: identical content is no new statement, as card TW61 rules; the reason points to card TW8's confirmation for a guess. The reasons name facet and ids, never a key or a value.

**Consequence.** Two keys for one preference stay two slots (the card's risk).
