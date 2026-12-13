---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - biome.json
  - research/smoke/gv2-guard-smoke.json
supersedes: none
---

**What.** `make lint` failed after the rebase: biome formats every JSON file it is not told to skip, and the smoke result, written by `results_io.write_result` in the results' own layout, is not in biome's layout.

**Why.** `research/results` is excluded in `biome.json`; the new `research/smoke` folder was not.

**Result.** `biome.json` excludes `research/smoke` as it excludes `research/results`; `make lint` passes, its one info (a template literal in `packages/pi-extension/test/harness.ts`) older than this card.

**Consequence.** None.
