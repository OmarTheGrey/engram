---
date: 2026-12-02
author: claude-agent
type: change
card: E9.9b
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** Review finding E99B-6: ADR 0049 gains a dated amendment of 2026-12-02, and decision 5 a pointer to it; `docs/decisions/consistency.md`'s 0049 row and finding F1 are updated.

**Why.** Decision 5 still said a screen-held item "carries no grants", the amendment of 2026-12-01 said "The code does not do this yet", and the consistency rows still read F1 as open, though the code now refuses the owner (`docs/log/2026-12-01-e9-9b-finding-mutant-and-adr-wording.md` named only the second).

**Result.** The amendment states the rule the code holds, the refusal without a count (E99B-2), the three readings of E99B-4, E99B-5 and E99B-7, and the open reverse order (E99B-1, card E9.9c). Row 0049 reads "holds for guard and screen holds"; F1 reads closed, with E9.9c named.

**Consequence.** Card ADRC's next pass finds these lines current.
