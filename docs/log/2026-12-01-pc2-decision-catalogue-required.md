---
date: 2026-12-01
author: claude-agent
type: decision
card: PC2
chapter: design
pillar: research
hypothesis: H4
evidence:
  - research/configs/pilot-roster.json
  - packages/runner/src/answers.ts
  - packages/runner/src/model/cassette.ts
supersedes: none
---

**What.** A free model must be in pi-ai 1.3.0's OpenRouter catalogue on the `openai-completions` API, and a paid entry outside the catalogue gets no ratio.

**Why.** The runner resolves a model only through the catalogue (`answers.ts`: "no live model ... to answer a cache miss"), and only `openai-completions` sends the seed (`SEEDED_APIS`). A listed model the runner cannot call cannot serve a pilot. The card does not name this criterion; it was fixed with the rule, before the endpoint lists were read.

**Result.** Four free models were excluded by it: Baidu's ERNIE 5.5 Flash, Liquid's LFM 3, Particle 1 and Recursive's Flint 1.0.

**Consequence.** If wrong (a model could be registered beside the catalogue), those four would compete for the three free slots; a pi-ai upgrade may also add them.
