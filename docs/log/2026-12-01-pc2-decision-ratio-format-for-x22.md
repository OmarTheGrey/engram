---
date: 2026-12-01
author: claude-agent
type: decision
card: PC2
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/pilot-roster.json
  - research/scripts/pilot_roster.py
supersedes: none
---

**What.** The format card X22 reads: each `roster` entry of `research/configs/pilot-roster.json` has `model` (the runner's id), `free`, `ratio` (`{input, output}` or null) and `ratio_reason` (null or a string); since the fix pass, `ratio.cache_read` and `cache_read_reason` too.

**Why.** X22 converts ledger dollars to billed dollars and refuses a model with no ratio. A pinned call is billed at its endpoint's price, so the ratio is the pinned endpoint's listed price over pi-ai 1.3.0's catalogue price (`model.cost`), input and output apart.

**Result.** Billed input dollars are ledger input dollars times `ratio.input`, likewise output and cache reads. `free: true` means billed zero (ratio null, reason "free"). A paid entry with a null ratio carries its reason and should be refused under the cap. The test refuses a paid entry with neither.

**Consequence.** X22 needs no other field; a reread listing changes ratios only through a regenerated roster.
