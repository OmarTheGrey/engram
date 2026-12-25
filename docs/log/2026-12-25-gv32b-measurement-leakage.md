---
date: 2026-12-25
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
  - packages/server/test/leakage.test.ts
  - packages/cli/test/parity.test.ts
supersedes: docs/log/2026-12-25-gv10-measurement-leakage.md
---

**What.** h1-leakage rerun by its script after this card's probes: `POST /policy/history` for every probe actor, and `engram policy history` through the CLI and the terminal interface. HTTP probes 4,622 to 4,630, CLI 2,348 to 2,356, TUI 2,352 to 2,360; totals 9,922 to 9,946; leaks 0 on every surface. New sha256 2ace452a.

**Why.** The card's leak-suite probe per new route and command; the row is a proof of concept, not a hypothesis result.

**Result.** No leak; the counts move by the probes added and nothing else. A first run, on a loaded machine, recorded `suite_passed` false: the CLI's positive control passed its 120 second limit by five seconds. The file passed alone, and the rerun committed here passed whole.

**Consequence.** The MANIFEST row, the register and the results page carry the new hash; the claims ledger is unchanged.
