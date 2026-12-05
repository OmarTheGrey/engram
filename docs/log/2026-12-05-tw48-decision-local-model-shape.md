---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW48
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/tasks/TW48.md
  - docs/decisions/0017-cached-metered-seeded-model-calls.md
  - docs/decisions/0033-shared-model-package.md
  - research/configs/local-models.json
supersedes: none
---

**What.** The local provider's shape, decided by the orchestrating session under the lead's delegation of 2026-12-03.

**Why.** The card left the version, the folder, the key and the offline rule open.

**Result.** node-llama-cpp 3.22.3, not 3.22.4: 3.22.4 is ten days old. Weights in `.engram/models` (or `ENGRAM_LOCAL_MODELS`, so worktrees share one copy), from `unsloth/Qwen3-4B-Instruct-2507-GGUF`, Q4_K_M; Qwen publishes no GGUF of 2507. The build goes into the model id, `local/<name>/<backend>-<fingerprint>`, so every cache key and folder names it without touching `cacheKey`. Offline, a live run is allowed only when every model it calls is local. Spend is metered at zero. A local model is never a registered model slot: M1 and the judge stay as `research/configs/pilot-roster.json` pins them.

**Consequence.** No ADR: no registered config can name it.
