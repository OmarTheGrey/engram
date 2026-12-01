---
date: 2026-12-01
author: claude-orchestrator
type: decision
card: none
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - docs/tasks/lead-decisions.md
  - docs/tasks/poc-plan.md
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
supersedes: none
---

**What.** The lead accepted the six recommendations ADR 0054 left open, changing one: both judges become `openai/gpt-6.1-terra` ("make the judge gpt 6 terra not gpt 4o").

**Why.** Card PC1 needed these answers to rewrite the pre-registration.

**Result.** Gate C is H1's pilot table on M1 with intervals by 20 December 2026, with no pivot. `prereg-v1` is tagged and deposited after PC1, before 15 December. The label audit stays. An unseeded free endpoint is allowed, labelled, only if fewer than two honour `seed`. GateMem's and LongMemEval's judges become `openai/gpt-6.1-terra`; B1's model and H5's simulator stay. The five open absorb cards merge when ready; X22 and L10 land before the pilots that need them.

**Consequence.** Pilot scores are no longer directly comparable with either paper's published numbers, and B1's band was set from GateMem's GPT-4o-judged figures. PC1 to PC3 carry the new judge. The five absorb cards start now.
