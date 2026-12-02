---
date: 2026-12-01
author: claude-agent
type: failure
card: E9.14
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/configs/results-register.json
supersedes: none
---

**What.** `make results-register` refused the new section before its measurement entry existed.

**Why.** The register requires a current measurement entry citing each row.

**Result.** It ran again after the entry was written.

**Consequence.** Nothing.
