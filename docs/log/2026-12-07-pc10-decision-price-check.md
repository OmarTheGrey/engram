---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: PC10
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/price-check.ts
  - packages/runner/test/price-check.test.ts
  - packages/runner/scripts/run.ts
  - AGENTS.md
supersedes: none
---

**What.** Before a live run makes its first call, and on `RESUME=1` of one, the runner reads OpenRouter's public endpoint listing for each model pinned to one endpoint and refuses, exit 2, when the endpoint is gone or its input, output or cache-read price differs from `research/configs/spend-ratios.json`. The lead approved it on 2026-12-07 ("Sounds good").

**Why.** The cap converts with the recorded ratios, so a silent price change makes it miscount, as V4 Pro's ninefold rise would have.

**Result.** The comparison is pure and tested on listings built in the tests; the fetch is injected (Node's built-in `fetch`, no dependency). `ENGRAM_PRICE_LISTINGS=<folder>` reads saved listings in place of the network, the seam for tests. `REPLAY=1` and `COUNT=1` never check; under `ENGRAM_OFFLINE=1` a live run is refused before it.

**Consequence.** A refusal is answered by a new listing and pull request.
