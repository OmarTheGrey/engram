---
date: 2026-12-26
author: claude-orchestrator
type: measurement
card: GV24
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/configs/leakage.json
  - research/scripts/leakage.py
  - packages/server/test/leakage.test.ts
supersedes: docs/log/2026-12-25-gv24-measurement-leakage.md
---

**What.** h1-leakage rerun by its script on this card stacked on cards GV32b and GV34. Over card GV34's row (9,986 probes, sha256 45aeceea) this card's five view as and withheld probes, each sent twice, add ten to each of the four probe actors: HTTP 4,670 to 4,710 for them and 1,210 to 1,220 for the others; totals 10,026. Fifteen canaries, 0 leaks on every surface. New sha256 70522246.

**Why.** The two cards' probes had been counted apart, never together. The run was on card GV34's code before its last commits, which touch no route.

**Result.** No leak; the counts move by the probes added and nothing else.

**Consequence.** The MANIFEST row's hash, the register and the results page follow. The row stays a proof of concept on a fixture workspace, not a hypothesis result.
