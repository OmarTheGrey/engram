---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW48
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/model/src/local-tools.ts
  - packages/model/src/local-llama.ts
  - packages/model/src/local.ts
  - packages/runner/src/live.ts
  - packages/cli/src/doctor.ts
  - docs/decisions/0017-cached-metered-seeded-model-calls.md
  - biome.json
  - "make test-one T=packages/model/test/local.test.ts"
supersedes: none
---

**What.** Card TW48's review fix pass closes all nine findings: tool turns under a grammar with strict reading, retries and fail-closed (1, 2); a local judge resolved (3); adapters in the fingerprint (4); old builds replayable (5); ADR 0017 amended (6); deps row, biome's restricted imports, doctor's sidecar and `--rehash-models`, the seed explained (7); `make local-model-demo` (8); the log entries (9). The provider version is 3, so the build ids are new.

**Why.** The independent review of 2026-12-05.

**Result.** Pilot-run code edited: `packages/runner/src/live.ts`. Registered bytes: every `RUNNER_FIXTURES` config replays with zero new calls, `make bench BENCH=gatemem` too, and the five MANIFEST rows reached before give their sha256; none moved.

**Consequence.** Item 2's "tagged only" was closed another way (`2026-12-05-tw48-decision-tool-turn-grammar.md`).
