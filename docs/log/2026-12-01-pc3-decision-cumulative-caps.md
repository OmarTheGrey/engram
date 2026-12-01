---
date: 2026-12-01
author: claude-agent
type: decision
card: PC3
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/pilot-design.json
  - research/results/h1-pilot-design.json
  - research/scripts/pilot_design.py
  - packages/runner/src/spend-cap.ts
supersedes: none
---

**What.** Each pilot's configs carry `spend_cap_usd` equal to the running total of the planned high estimates in run order H1, H4, H2, H3, H5, rounded up to the cent: 82.79, 107.54, 157.50, 189.27, 249.42. Sizing stays on the high estimate, with no 1.25 factor. The orchestrator decided this under the delegation, from review findings PC3-B1 and PC3-S1.

**Why.** One cap of 250 let an overrun in an early pilot spend a later one's share.

**Result.** The runner pauses a session that could cross the cap, so each overrun stops its own pilot. More calls per session (`turn_limit` 8, against 4 at the high): H1 pauses at 82.79. tau2 running to 200 steps: H5 pauses at 249.42. Reasoning off ignored (total 636.30): H1 pauses at about a third of its sessions. An underrun passes forward.

**Consequence.** Raising a cap is the lead's.
