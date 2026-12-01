---
date: 2026-12-01
author: claude-agent
type: decision
card: PC1
chapter: design
pillar: research
hypothesis: H5
evidence:
  - docs/research/preregistration.md
  - docs/tasks/H5P.md
  - research/configs/spend-ratios.json
supersedes: none
---

**What.** Card H5P's drafted simulator (rows 14 and 22, and the proposed section's Models bullet) is `openrouter/openai/gpt-6.1-terra`, sent no temperature and reasoning effort none at OpenAI's endpoint, still marked as the lead's to approve; retail's natural-language judge stays routed to `openrouter/openai/gpt-4.1` as drafted.

**Why.** The lead's answer of 2026-12-01, "update the simulator from 4.1 to 6 terra", names the simulator only. Moving tau2's own retail judge as well would change the benchmark's grader without the lead's word.

**Result.** The simulator's ratio is the one card PC2 recorded in `research/configs/spend-ratios.json`; the retail judge's ratio is owed there before any retail run. H5's pilot runs airline and calls no judge.

**Consequence.** A question for the lead: whether retail's judge also moves to terra for a later full-size H5.
