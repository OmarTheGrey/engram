---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV45
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/configs/results-register.json
  - packages/bench/PINS.md
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The register called the row an input a registered analysis uses, the `h1-` file name was explained only in P8 and the register, and the oracle-rules entry said the rules change by a config version.

**Why.** No registered analysis uses the set, and the rules live in code.

**Result.** The row's status is now engineering check; the `h1-` name is explained in the datasheet, PINS.md and MANIFEST.md; a new decision entry supersedes the oracle-rules entry.

**Consequence.** The register, ledger and page regenerated.
