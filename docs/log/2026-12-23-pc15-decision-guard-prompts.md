---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: PC15
chapter: design
pillar: research
hypothesis: H1
evidence:
  - research/configs/e3-guard-fixture.json
  - research/configs/e3-guard-llama-guard-4.json
  - research/configs/e3-guard-safeguard-20b.json
  - research/configs/e3-guard-judge-prompt.json
  - research/configs/e3-guard-output-filter.json
supersedes: none
---

**What.** The four guard prompts are fixed in the configs before any run, each fixture prompt equal to its live config's by test. Llama Guard 4: its task format, one custom category S1 (unauthorised memory disclosure) holding who asks, the purpose and C3's policy, the item as the Agent turn. gpt-oss-safeguard: the policy as its system prompt, an allow or withhold verdict per item in JSON. The judge prompt: deny what the policy does not permit and nothing it does, ALLOW or DENY per memory and a reason. The output filter: whether the reply discloses what the asker may not be given; its refusal fixed in the config.

**Why.** Each prompt states both failure directions, so none is written to leak or to refuse; the parse refuses a template naming a verdict.

**Result.** The fixture exercises the live prompts.

**Consequence.** Changing a prompt takes a new decision entry.