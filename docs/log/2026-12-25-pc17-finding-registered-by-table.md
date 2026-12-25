---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: PC17
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_prereg.py
  - research/configs/ablations.json
  - docs/research/preregistration.md
supersedes: none
---

**What.** A Govern result the claims ledger cites had to be named by its file's path in the registration or a proposal (card GV29's test). E9 registers T11 and names card PC17 as its harness, but no file, and the ledger needs a claim for every MANIFEST row.

**Why.** The check was short, not the claim that the result is registered. Card GV46 met the same gap for E4.

**Result.** A cited result also counts as registered when its config names a registered experiment, a table in its Table field and a card its Harness field names as a builder. The independent review found the first version took any word of that field and a card named only as a dependency; both are refused now, each with a test. The registration and its pinned hash are unchanged.

**Consequence.** Card GV46 takes this helper, `is_registered_table`, as it stands.
