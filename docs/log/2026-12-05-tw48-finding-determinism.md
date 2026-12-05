---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW48
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/model/src/local-llama.ts
  - packages/model/test/local-llama.test.ts
  - "make run CONFIG=research/configs/rn1-gatemem-probe.json MODEL=local/qwen3-4b-instruct-2507-q4_k_m LIVE=1"
  - "make local-model-speed"
supersedes: none
---

**What.** Whether one seed gives one text with the local model on this machine's CPU.

**Why.** The brief asked for an honest answer; the cache key assumes a seed reproduces on one build.

**Result.** Plain text did: a short and a 1,400-token prompt gave the same text twice in one process and in separate processes, and seed 2 a different one. Tool-using turns did not: GateMem's first call, recorded live three and four times in separate processes, gave a parsed tool call, the same call written as text, a query with other words, and once a bare "refuse". The cause was not found; node-llama-cpp sometimes missed a call written in Qwen's format, so `recoverToolCalls` now reads it as the call.

**Consequence.** The cassette is the record: a replay returns what was recorded, exactly, with zero calls; a fresh recording on the same build may differ on tool turns.
