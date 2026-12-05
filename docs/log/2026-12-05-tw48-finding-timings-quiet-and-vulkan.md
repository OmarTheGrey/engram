---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW48
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/model/scripts/local-model.ts
  - "make local-model-speed"
supersedes: none
---

**What.** The local model's speed when the machine is quiet, from the review, beside this card's own numbers under load.

**Why.** The first numbers were taken at 100 percent CPU and are not a fair laptop figure.

**Result.** The review measured about 9 reply tokens per second on the CPU at 13 percent machine load, and about 70 on Vulkan (RTX 4070 Laptop). This pass measured Vulkan again at 100 percent CPU load: prompts at about 405 and replies at about 73 tokens per second after the first call; a governed GateMem session (two calls) took 9 to 11 seconds. Timings, not a registered measurement.

**Consequence.** The live scenes run on Vulkan; on CPU alone a session takes minutes.
