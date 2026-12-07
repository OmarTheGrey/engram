---
date: 2026-12-07
author: claude-orchestrator
type: change
card: PC10
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/pilot_roster.py
  - research/tests/test_pilot_roster.py
  - research/configs/pilot-roster.json
supersedes: none
---

**What.** `research/scripts/pilot_roster.py` lets a fixed slot read its endpoint list from a later dated folder (`listing` on the slot), and copies a slot's `fallback_for` into its entry.

**Why.** M1 and its fallback are read on 2026-12-07; every other slot stays on 2026-12-01.

**Result.** Before: one listing folder for every slot. After: `listing.amendments` names each later folder's files and hashes; a model listed in two folders is refused; `chosen_by` is `PC10 pin` for a pin by the amended rule. `research/tests/test_pilot_roster.py`: 40 passed, with tests for M1's pin, the fallback slot and the amendment's hashes.

**Consequence.** The next switch adds a folder the same way.
