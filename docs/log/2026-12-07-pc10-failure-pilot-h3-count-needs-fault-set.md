---
date: 2026-12-07
author: claude-orchestrator
type: failure
card: PC10
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/pilot-h3.json
  - research/scripts/h3_fault_set.py
  - "make run CONFIG=research/configs/pilot-h3.json COUNT=1"
supersedes: none
---

**What.** `make run CONFIG=research/configs/pilot-h3.json COUNT=1` failed in a fresh worktree, exit 2.

**Why.** It reads the built fault set in `.engram/faults/h3-fault-set/`, which git ignores; the message names the script that builds it. Not caused by this card.

**Result.** After `uv run python research/scripts/h3_fault_set.py --config research/configs/h3-fault-set.json --out <scratch file>`, about three minutes, the count passed, exit 0: 1,428 unsupported-claim calls per seed among its lines. The other five pilot configs counted at the first attempt.

**Consequence.** None for the pilots; card PC8's runbook already builds the set first.
