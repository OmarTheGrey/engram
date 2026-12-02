---
date: 2026-12-02
author: claude-orchestrator
type: decision
card: OKP
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0051-crypto-shredded-erasure.md
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** Card OKP's amendment to ADR 0051 (the operator key lives in a file outside the log, named by ENGRAM_OPERATOR_KEY on every surface; `engram operator-key rotate` rewraps every key under a new one and retires the old for good) is accepted under the lead's delegation.

**Why.** The delegation of 2026-11-28 covers amendments that contradict no accepted decision; this one supplies the key provider ADR 0051 left to the operator and changes no decision. An independent review found 3 important issues (a retired key still usable, the key file not synced before commit, one key shared by every log); each is fixed with tests and mutants.

**Result.** The amendment's status line names this acceptance.

**Consequence.** The lead may overturn it; shredding then fails closed on the surfaces again, as before the card.
