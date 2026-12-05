---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW61
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0004-provenance-and-source-trust.md
supersedes: none
---

**What.** The first form of ADR 0004's amendment of card TW61 said the rule's cost "is the same as card E2.15's grant rule already sets for that item". It was wrong.

**Why.** E2.15's grant rule refuses a grant; it never changes a kind. The first rule demoted the person's own fact to `model` for good after one agent no-op, which the profile, the export and every reader saw: a cost E2.15 never set.

**Result.** The amendment now says what the rule costs and what it does not: an agent's no-op records its own version as `model`, the person's next save is `user` again, and only E2.15's grant refusal stays for good.

**Consequence.** Amendments state costs from the code, checked by a test.
