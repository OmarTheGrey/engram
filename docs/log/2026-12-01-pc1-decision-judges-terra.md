---
date: 2026-12-01
author: claude-agent
type: decision
card: PC1
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/pilot-roster.json
  - docs/tasks/lead-decisions.md
  - docs/research/preregistration.md
supersedes: none
---

**What.** The pilot programme's Models registers both judges as `openrouter/openai/gpt-6.1-terra`, sent no temperature, at reasoning effort none, on OpenAI's endpoint, while the confirmatory design keeps its registered GPT-4o judges and the smoke run and B1 keep theirs.

**Why.** The lead's answer 5 of 2026-12-01, "make the judge gpt 6 terra not gpt 4o", and "Terra, no temperature" the same day, for the pilots; B1's GPT-5.4 stays as registered.

**Result.** The text quotes both answers and states that a judge other than the benchmarks' own makes the pilots' judged numbers incomparable with the published ones.

**Consequence.** Card PC5 calls the new judge first in H1's pilot, since the smoke run still uses GPT-4o.
