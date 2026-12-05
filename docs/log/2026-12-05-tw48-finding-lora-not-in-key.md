---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW48
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/model/src/local.ts
  - packages/model/test/local.test.ts
supersedes: none
---

**What.** The first build attached LoRA adapters per call but left them out of the cache key: an adapted call and a plain call with the same request shared one cassette entry.

**Why.** Found by the review; card TW57 will serve adapters through this provider.

**Result.** An adapter is now `{path, scale, sha256}` (`loraAdapter` hashes the file); its sha256 and scale go into the build fingerprint, so an adapted model has its own id and its own key. The file is checked against its hash before it is attached. `samplingParams.lora`, which bypassed the id, is gone: adapters are given to the provider or the `ModelCall`. A test holds that an adapted call never answers from a plain call's cassette.

**Consequence.** A plain build's id is unchanged.
