---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV29
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - research/configs/guard-workload.json
  - research/configs/guard-quiet-limits.json
  - research/configs/perf-budget.json
supersedes: none
---

**What.** Each criterion is fixed now, before any measured run: P9 judges by the workload file's verdict rule at its sha256, the quiet limits only tightened; P10's band is 1.5 for the judged run, a rerun only narrowing it; E9's "five runs" would read as card GV2's ten if P9 were registered, E9's median and range printed beside the bootstrap interval.

**Why.** The card's risk: a proposal written after its numbers are known is no pre-registration. The parity config let the first rerun set the band, which could widen it after the cells were seen.

**Result.** Every entry's Seen field names the runs already seen (card X15's cells, card GV2's and GV8's smokes, card GV23's loaded run) and says its criterion is fixed before any further run; a test checks it.

**Consequence.** A verdict stays an engineering verdict, outside every Holm family.
