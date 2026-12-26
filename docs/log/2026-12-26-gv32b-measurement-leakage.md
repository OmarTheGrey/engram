---
date: 2026-12-26
author: claude-orchestrator
type: measurement
card: GV32b
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/configs/leakage.json
  - research/scripts/leakage.py
  - packages/server/test/leakage-kit.ts
supersedes: docs/log/2026-12-25-gv32b-measurement-leakage.md
---

**What.** h1-leakage rerun by its script with a fifteenth canary: a scope named in a colleague's recorded membership changes, each recorded by a process one of the four probe actors started. Probes: HTTP 4,630, CLI 2,356, TUI 2,360, MCP 552, pi 48; 9,946 in all, 0 leaks. New sha256 844587df.

**Why.** The earlier run of this card recorded every such change as `process:engram`, which no suite probes as, and so counted 0 leaks over code that leaked them (docs/log/2026-12-26-gv32b-failure-leak-suite-never-probed-its-recorder.md).

**Result.** The probe counts are the earlier run's, since no probe was added; only the canary list and the config's limits moved. On the code before the fix the same suites fail for every probe actor, over HTTP and by the agent profile's tools.

**Consequence.** The MANIFEST row, the register and the results page carry the new hash. The row stays a proof of concept on a fixture workspace.
