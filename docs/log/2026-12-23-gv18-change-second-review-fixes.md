---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/view/src/view.ts
  - packages/cli/src/commands.ts
  - packages/cli/src/log.ts
  - packages/core/src/receipt.ts
  - packages/pi-extension/src/extension.ts
  - packages/view/test/rolled-up.test.ts
  - packages/cli/test/log-cut.test.ts
supersedes: none
---

**What.** The second review's fix pass. The shared view reads `rolled_up`: the inspector and the terminal interface say which rollup, file and sha256 hold a rolled-up read's rows, and `engram explain` prints the same line, in `--json` too. The pi extension's explain tool names the rollup as `memory_explain` does. The receipt counts rollup boundaries in the chain, not the side table. A cut's file reaches its name by a hard link; a leftover temporary file is named by the next cut. The `memory_explain` test uses seeded keys; `ExplainResponse.counts` says when it is null.

**Why.** The second review's blocking finding and four smaller points.

**Result.** Each fix had a failing test first; gates are in the pull request.

**Consequence.** Pilot-run code edited: packages/pi-extension/src/extension.ts (`memory_explain`, changed only for a rolled-up read, which no run's scratch log holds). Registered bytes: presets untouched; `make bench BENCH=gatemem` predictions checked against the first build's sha256.
