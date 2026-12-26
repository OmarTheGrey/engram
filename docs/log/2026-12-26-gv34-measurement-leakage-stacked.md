---
date: 2026-12-26
author: claude-orchestrator
type: measurement
card: GV34
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/configs/leakage.json
  - research/scripts/leakage.py
  - packages/server/test/leakage.test.ts
supersedes: docs/log/2026-12-26-gv32b-measurement-leakage.md
---

**What.** h1-leakage with card GV32b's fifteenth canary and this card's audience probes: 9,986 probes, 0 leaks. New sha256 45aeceea.

**Why.** The stack needs both cards' changes.

**Result.** The script gave these bytes, `suite_passed` true, with one test worker on card GV21's tree at a971b5dcf, which stands above this card's 2bb521a6f. That run's file was discarded, so the committed file was rebuilt from card GV32b's row and the 40 probes by the script's own writer, and has the same sha256. On this card's own code (b23981533) the script ran twice today: every byte the same but `suite_passed`, false, since the denied-id test of leakage.test.ts ran past its 30 s limit (74 of 75 tests pass). That file passed whole, by itself, there at 18:32.

**Consequence.** A run of the row on this head with the suite passing is still owed, by the whole run on the merged head.
