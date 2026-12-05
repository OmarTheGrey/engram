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
  - research/configs/local-models.json
  - "make local-model-speed"
  - "ENGRAM_LOCAL_BACKEND=vulkan make local-model-speed"
supersedes: none
---

**What.** Card TW48's model, Qwen3-4B-Instruct-2507 Q4_K_M (16,384-token context, batch 512), timed on the demonstration laptop: Intel i9-14900HX (24 cores, 32 threads), 32 GB RAM, NVIDIA RTX 4070 Laptop (8 GB), Windows 11, no Docker.

**Why.** The research had not measured CPU speed on this laptop.

**Result.** CPU, while other agents held the processor at 100 percent and 80 percent of RAM: loaded in 14 s; a 168-token prompt at 8 to 96 tokens per second, the reply at 1.6 to 6.3. Vulkan on the RTX 4070: loaded in 19 s, a first call of 28 s (warm-up), then prompts at about 410 and replies at about 72 tokens per second. CUDA did not load: node-llama-cpp reports the NVIDIA driver but no CUDA runtime. These timings depend on load and are not a registered measurement.

**Consequence.** The demonstration's live mode should run on Vulkan; CPU works, slowly.
