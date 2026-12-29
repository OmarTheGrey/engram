---
date: 2026-12-29
author: claude-orchestrator
type: decision
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/perf/baseline/speed_table.py
  - research/tests/test_speed_table.py
  - docs/speed.md
supersedes: none
---

**What.** The baseline keeps its samples, its config and its script in one folder. The table the script writes is not committed: `docs/speed.md` names its sha256.

**Why.** The table held nothing the samples do not, at 2.2 MB and 84,000 lines, and every later sample would have rewritten it.

**Result.** The script reads only that folder, never the product, so the page comes out the same on any later commit. Only adding samples asks for the product they were taken on. After a rebase onto a later product the check passed. A test reads the page against the samples, and another lists every file the script opens.

**Consequence.** The 248 frozen entries are timed later, from a checkout of the product the baseline was taken on, and do not hold the card.
