---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW48
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0017-cached-metered-seeded-model-calls.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0017 still said a live run refuses under `ENGRAM_OFFLINE=1` and that only `openai-completions` is seeded, while the first build changed both.

**Why.** Found by the review.

**Result.** ADR 0017 gains an amendment dated 2026-12-05, by card TW48 under the lead's delegation and words of that day: an all-local live run is allowed offline and metered at zero; the local API is seeded; a local model's id names its build and adapters; a replay is exact and a fresh recording may differ. `docs/decisions/README.md` notes it and `consistency.md` gains row N20.

**Consequence.** The record and the code agree.
