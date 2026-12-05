---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW48
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/runner/src/live.ts
  - packages/runner/test/local-live.test.ts
supersedes: none
---

**What.** A config whose judge was `local/<name>` passed the offline gate and then failed every judge call.

**Why.** Found by the review. `liveConfig` resolved the answer model to its build but left `judge.model` as `local/<name>`, which the `local` provider does not list; AGENTS.md said a local judge worked.

**Result.** `liveConfig` and `replayConfig` now resolve a local judge through the same `runModel` as the answer model. A test records a config with a local judge, checks `judge.model` is the build's id, and asks the judge call through `builtinLiveModels()` on the stand-in engine.

**Consequence.** A scene may judge with the local model too, offline.
