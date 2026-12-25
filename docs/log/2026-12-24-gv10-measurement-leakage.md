---
date: 2026-12-24
author: claude-orchestrator
type: measurement
card: GV10
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/configs/leakage.json
  - research/scripts/leakage.py
  - packages/server/test/leakage.test.ts
supersedes: none
---

**What.** h1-leakage rerun by its script after card GV10's probes: a read with a purpose, a read by id with a purpose under every canary id and the never-held one, and a guard with a purpose, each refused alike (400) under the medium preset, which lists no purposes. HTTP probes 4,470 to 4,562 for the four probe actors and 1,148 to 1,183 for the others; totals 9,770 to 9,862; leaks 0 on every surface. New sha256 dd45dac9.

**Why.** The card's leak-suite probe per new parameter; the row is a proof of concept, not a hypothesis result.

**Result.** No leak; the counts move by the probes added and nothing else.

**Consequence.** The MANIFEST row, the register, the results page and the claims ledger carry the new hash.
