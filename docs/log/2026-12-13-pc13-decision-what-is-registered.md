---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: PC13
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - research/results/h1-arms-cost.json
supersedes: none
---

**What.** Registered, each estimation only, with its table and recounted cost in billed dollars: E1 instruction on every H4 model (T3, F2; 1.16 to 14.30); E2 the six-arm demonstration on the benchmark's test split (T5; 3.57 to 28.07); E3 guard models (T6; 2.89 to 25.21); E4 row-level security (T6; 0); E5 the deadline curve (T9, F5; 0.06 to 0.47); E6 the labeller (T10; 0.04 to 0.13); E7 the judge check (T17; 0.10 to 2.08); E8 residual leaks by family (T2; 0); E9 the model-free tables (0). Also: the cluster bootstrap, Holm over H1, H2 and H4, H2's co-primary, proposal P8.

**Why.** The lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Result.** With card PC11's design, 14.88 to 140.47, under 150.

**Consequence.** No cut applies; P7 and U8 to U16 stay unregistered.
