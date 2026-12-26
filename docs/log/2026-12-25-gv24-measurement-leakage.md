---
date: 2026-12-25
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
  - packages/mcp/test/leakage-agent-profile.test.ts
supersedes: docs/log/2026-12-25-gv10-measurement-leakage.md
---

**What.** h1-leakage rerun by its script after card GV24 added the probes of `POST /guard/view-as` (viewing as dana, who reaches every canary, as sam, and with a purpose) and `POST /guard/withheld`. HTTP probes 4,622 to 4,662 for the four probe actors (10 more each) and 1,198 to 1,208 for the others; totals 9,922 to 9,962; leaks 0 on every surface. New sha256 f3ade0f1.

**Why.** The card's leak-suite probe per new route; the row is a proof of concept, not a hypothesis result.

**Result.** No leak; the counts move by the probes added and nothing else.

**Consequence.** The MANIFEST row's hash, the register and the results page carry the new hash; its commit cell still names 9b3fcd0bb, which holds the unchanged script, until the merge names its own.
