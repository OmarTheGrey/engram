---
date: 2026-12-01
author: claude-agent
type: finding
card: L10
chapter: limitations
pillar: research
hypothesis: H3
evidence:
  - research/scripts/h3_fault_set.py
  - research/results/h3-fault-set.json
  - research/results/h3-lint-floor.json
  - packages/bench/src/faults/labels.ts
  - fixtures/fault-sets/longmemeval/README.md
  - docs/tasks/backlog.md
supersedes: docs/log/2026-11-19-l2-review-finding-superseded-prompt.md
---

**What.** Card L2's caveat on superseded recall describes the old prompt; since card L10 the prompt counts a later update of the same attribute as a contradiction, so superseded recall measures whether the model follows that rule.

**Why.** Review finding L10-1: `limits.superseded` in `h3_fault_set.py`, copied into `h3-fault-set.json` and `h3-lint-floor.json`, and the superseded subtype's description in `labels.ts`, which reaches the fault set's labels, still say the prompt asks only whether both can be true at once.

**Result.** The fixture README, not a result, is reworded here. The four texts above would move `h3-fault-set` and every row hashing its set, outside this card, so a backlog row rewords them when that row next moves, before card PC8 reports.

**Consequence.** Superseded and conflict recall are still reported apart; nobody should quote the old caveat.
