---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW24
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - packages/server/test/leakage-kit.ts
  - packages/server/test/leakage.test.ts
  - research/configs/leakage.json
supersedes: none
---

**What.** The batch-filter probes of the leak suites asked about ingest batches no canary was staged in, so every plan they read was empty for every actor, the owner included: a zero there could not have been anything else.

**Why.** The canary workspace of card E8.16 had no write path through an ingest.

**Result.** A fourteenth canary, `staged`, enters by a new write path, `ingest-stage`: a row with card TW21's ingest ref (batch `e8.16`, reader `claude-code`), left pending in dana's person scope. The HTTP suite probes `e8.16` and `claude-code` apart and together, and every provenance kind, and plans and acts on the staged row's id; a new test shows the owner's plan carries the canary and no probe actor's or the control's does. `research/configs/leakage.json` now says fourteen canaries.

**Consequence.** The leakage row moved (the measurement entry of 2026-12-09).
