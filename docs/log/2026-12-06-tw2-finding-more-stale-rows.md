---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW2
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/consistency.md
  - docs/decisions/0046-replay-validation-source.md
supersedes: none
---

**What.** Two consistency rows the card does not name were stale too: I2's sources and M8.

**Why.** Rows citing ADR 0042 decision 4 were read beside I4 and M5.

**Result.** I2 said "0042 decision 4 keeps MCP at `model`", true now of content calls only. M8, "no surface exposes `replay`", agree, no longer held: ADR 0046's amendments of cards E9.6 (2026-12-03) and E8.18 (2026-12-04) let `POST /procedures/check` and `/procedures/admit` and the agent profile's two procedure tools carry one, stated by 0046. Card TW2 noted I2's sources and judged M8 again as refine, stated (`docs/log/2026-12-06-tw2-decision-beyond-the-list.md`).

**Consequence.** agree 65, refine 82, contradict 26, over 173 pairs.
