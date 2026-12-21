---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV31
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/core/src/policy/retention.ts
supersedes: none
---

**What.** Two eviction channels are declared `kept` under the request kind `eviction-choice` and listed as limits: which item utility retires (it counts every reader's reads), and whether a write evicts at all (a budget also counts an item withheld from the writer). In every mode, a class holding an item withheld from the writer (card TW11) is worded with no id and no count.

**Why.** The coordinator's decisions (b) and (c). The eviction decision is registered (the plan's rule 7), so only its words change. Naming a withheld item was wrong in every mode.

**Result.** The withhold wording applies only while a withhold is in force, so a log that never held one is byte for byte as before. The kit reports both channels as declared and fails on anything undeclared.

**Consequence.** Counting only readable items would close the second channel: a later card's decision.
