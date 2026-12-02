---
date: 2026-12-02
author: claude-orchestrator
type: decision
card: ERASE-RES
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0010-retention-retires.md
  - docs/decisions/0051-crypto-shredded-erasure.md
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** Card ERASE-RES's amendments to ADR 0010 (adoption purges a record left under an erased id; E1.7's F7 decision superseded) and to ADR 0051 (Mem0 and Letta sealed under shred) are accepted under the lead's delegation.

**Why.** The lead's delegation of 2026-11-28 covers amendments that contradict no accepted decision. Both extend their ADRs; neither changes redaction. A review and a verification found 4 important issues, each fixed with tests.

**Result.** Both amendments' status lines name this acceptance. The remaining two-call window between the re-read and the delete is stated in ADR 0010 and has a backlog row for a conditional delete in the adapter contract.

**Consequence.** The lead may overturn either; a reversal of the ADR 0010 amendment restores E1.7's decision that a leftover record is refused and kept.
