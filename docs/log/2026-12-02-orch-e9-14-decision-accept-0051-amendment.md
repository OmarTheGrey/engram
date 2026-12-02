---
date: 2026-12-02
author: claude-orchestrator
type: decision
card: E9.14
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0051-crypto-shredded-erasure.md
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** ADR 0051's amendment of card E9.14 (the signed erasure receipt states the guarantee per store) is accepted under the lead's delegation.

**Why.** The lead's delegation of 2026-11-28 covers ADRs and amendments that contradict no accepted decision. The amendment changes no decision of ADR 0051; it states what a receipt proves per store and verdict. It went through an independent review (1 critical, 4 important findings) and two verification passes, each finding fixed with a test; 49 of 49 mutants are killed.

**Result.** The amendment's status line names this acceptance. Verdicts: valid only on positive evidence for every check; unchecked when a check cannot run, a store is missing or another, or (under redaction) the log's bytes may hold erased content; invalid only on evidence against the receipt.

**Consequence.** The lead may overturn it; a reversal would change the receipt's verdict rules, not the erasure itself.
