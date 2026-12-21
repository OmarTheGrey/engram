---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: PC18
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - research/tests/test_freeze.py
  - "make analysis-hash"
supersedes: docs/log/2026-12-14-pc18-decision-freeze-manifest.md
---

**What.** The freeze manifest covers every workspace file the thesis scripts and the converter run: 268 today (15 analysis, 4 scripts, 2 helpers, 230 converter, 5 configs, 12 input parts). The converter's TypeScript is walked transitively into workspace packages (`@engram/bench`, and through it most of `packages/core`), `import type` left out; installed packages are left to `uv.lock` and `pnpm-lock.yaml`. Configs, inputs and deviations as the superseded entry, a deviation now committed and naming whole paths.

**Why.** One level misses code that shapes the rows (`journal.ts`, the MEM-INV-Bench loader). A narrower boundary would rest on a judgement of which code matters; the real graph is checkable. The walk errs towards a file that does not run (two lazy imports).

**Result.** Tested against Python's and Node's own graphs.

**Consequence.** An edit to `packages/core` after the tag makes the thesis scripts refuse until a deviation entry names each changed file.
