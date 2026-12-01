---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.13
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/configs/h3-erasure-residue-shred.json
supersedes: none
---

**What.** Shred is measured as a new proof-of-concept row, `h3-erasure-residue-shred`, from the same script, leaving card X19's row as it is.

**Why.** The task asks for the shred variant without moving the existing bytes; a config key selects the mode.

**Result.** Without `erasure` the script passes no flag and the outcome carries no new field.

**Consequence.** The register shows both rows side by side.
