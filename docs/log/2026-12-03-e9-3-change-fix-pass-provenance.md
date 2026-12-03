---
date: 2026-12-03
author: claude-agent
type: change
card: E9.3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/knowledge.ts
  - packages/core/test/unit/plane/knowledge.test.ts
  - make test-one T=packages/core/test/unit/plane/knowledge.test.ts
supersedes: none
---

**What.** Review finding E9.3-1 fixed: a supersede's close is recorded with the earlier item's provenance actor at the less trusted of its kind and the kind the gate judged (card E8.7's `keptProvenance`), whatever status it lands with.

**Why.** Under review in team scope the close landed as a candidate recorded at the resolver's own provenance, and its approval raised a document item to kind user and could reattribute it, against ADR 0055, decision 4.

**Result.** A new test under a policy with review in team scope keeps kind document and actor person:omar on the held close and after another member's approval; it fails without the fix (mutant F1 killed). The inspector's fixture test asserts the same on the Knowledge profile.

**Consequence.** ADR XXXX, decision 4, states it.
