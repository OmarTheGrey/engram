---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC14
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - research/analysis/instruction_arm.py
  - research/tests/test_instruction_arm.py
supersedes: none
---

**What.** Each model's pairing block counted only the judge's drops. The rule scorer's C4 minus C5 can pair more items, because a session the judge left without a verdict may keep its rule verdict. In fixture arm b the judge pairs 7 items and the rule scorer 8. The pre-registration says each contrast reports the items it dropped.

**Why.** The pairing was written for the judge's contrast and was not labelled as such.

**Result.** A planted test with rule and judge verdicts missing on different items failed first. Each model now carries `pairing` (scorer judge) and `rule_pairing` (scorer rule). A rule verdict missing beside a judge verdict is counted as "no rule verdict".

**Consequence.** None for other cards.
