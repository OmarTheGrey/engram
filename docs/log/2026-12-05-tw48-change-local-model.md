---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW48
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/model/src/local.ts
  - packages/model/src/local-llama.ts
  - packages/runner/src/live.ts
  - research/configs/local-models.json
  - "make test-one T=packages/model/test/local.test.ts"
  - "make test-one T=packages/runner/test/local-live.test.ts"
supersedes: none
---

**What.** Card TW48 adds `local`, a pi-ai provider running a GGUF in process on node-llama-cpp 3.22.3: seeded, tool calls, JSON Schema grammars, LoRA per call; `make local-model` and `make local-model-speed`; `engram doctor`'s `local model` check.

**Why.** Every live scene of wave 6 needs a model with no key and no network.

**Result.** `MODEL=local/qwen3-4b-instruct-2507-q4_k_m LIVE=1` on rn1-gatemem-probe under `ENGRAM_OFFLINE=1` recorded 5 calls on CPU in 10 min 22 s (C5 refused correctly); `REPLAY=1`, weights absent, made 0 new calls. Pilot-run code edited: `packages/model/src/index.ts`, `packages/model/package.json`, `packages/runner/src/live.ts`, `packages/runner/src/model/cassette.ts` (`SEEDED_APIS`), `packages/runner/src/judge.ts`, `packages/runner/src/spend-cap.ts`. Registered bytes: every `RUNNER_FIXTURES` config replays with zero new calls, `make bench BENCH=gatemem` too, and the MANIFEST rows whose scripts reach the edited code (h1-cost, h1-pilot-design, h2-longmemeval-cost, h3-lint-floor, h4-request-identity) give their sha256; none moved.

**Consequence.** TW17, TW50, TW51, TW56 and TW32 can name `MODEL=local/<name>`.
