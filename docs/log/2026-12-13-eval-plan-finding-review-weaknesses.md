---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: none
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - docs/readings/litreview/2606.18829-gatemem.md
  - research/results/h1-mem-inv-admission.json
  - research/results/h2-longmemeval-ttl.json
supersedes: none
---

**What.** An independent review of the evaluation plan found three weaknesses.

**Why.** The plan must hold up for the Govern paper and the thesis.

**Result.** First, the headline holds by construction or on benchmarks that miss the claim: the enforced GateMem leak rate is near zero by design, MEM-INV-Bench under medium admits every entry, and LongMemEval's filter hides no turn on 446 of 500 questions. Second, the statistics were inherited from a three-seed design: 2,218 checkpoints from 91 episodes were resampled as independent items, and H4's power was simulated for three seeds. Third, the judge was to be checked against audit labels of benchmark keys, not replies, and the interim draft let a model judge its own column.

**Consequence.** The plan now uses cluster bootstrap intervals, re-derives H4's power, checks the judge against a rule and a second model, and fixes the interim protocol.
