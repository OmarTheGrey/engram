---
date: 2026-12-03
author: claude-agent
type: milestone
card: RN2
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/durable/run.ts
  - packages/runner/test/durable.test.ts
  - packages/runner/test/durable-imports.ts
  - research/configs/rn1-gatemem-probe.json
  - docs/decisions/XXXX-durable-runner-tasks-and-record-of-truth.md
supersedes: none
---

**What.** The durable runner is built: `ENGRAM_RUNNER=durable make run` runs a GateMem config's sessions as Pi Durable tasks, checkpointed in `<out>/durable`, several at once, rows in config order.

**Why.** Card RN2 and ADR 0001 decision 6; gap F14 of `docs/decisions/consistency.md`.

**Result.** RN1's config killed after its first row (`ENGRAM_RUNNER_WIDTH=1`, the process sent SIGKILL) and resumed with `--resume` writes results.jsonl sha256 `751dc615...ae66` and summary.json sha256 `fb6fd996...d28d`, the default runner's, with "model calls: 0 new" (`durable.test.ts`, forced restart). Widths 1 and 3 match too. A child process tracing module resolution resolves no pi-durable module on the default path. `make test-one T=packages/runner/test/durable.test.ts`: 13 passed; four mutants killed.

**Consequence.** No registered config, cassette or MANIFEST row moves: the flag is off by default.
