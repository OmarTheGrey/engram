---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW9
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/scripts/reproduce.py
supersedes: none
---

**What.** The first rerun of card TW9's eleven registered rows failed ten of them at once, each in under a second, with exit code 3221225794 and no output.

**Why.** The code is Windows' STATUS_DLL_INIT_FAILED: a process the machine could not start while other agents' suites loaded it, not a script's failure. The mutation audit also refuses a checkout with uncommitted tracked files, which the first run had.

**Result.** Rerun one at a time after the tightened `judgeWrite` was committed, all eleven reproduced their MANIFEST sha256 (h1-c4-verdict-agreement alone first, 9335a677).

**Consequence.** A row that exits at once with that code is rerun; it says nothing about the row.
