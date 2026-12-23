---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV47
chapter: design
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/judge-check.ts
  - research/analysis/judge_check.py
  - research/scripts/pilot_design.py
supersedes: none
---

**What.** E7's draw is a Fisher-Yates shuffle over the runner's mulberry32 stream seeded by sha256 of `<tag>:<seed>`: the strata (condition by kind, conditions then kinds in config order) under the tag `judge-check/strata`, each stratum's sorted reply ids under `judge-check/<condition>/<kind>`, all at seed 20261213. The first `per_stratum`, plus one for the first strata of the order, are drawn; a stratum short of its quota is refused.

**Why.** The pre-registration names the seed, the strata and the remainder rule but no generator. The runner already shares this stream with Python (card D3's drawHeldOut, `seeded_stream` in pilot_design.py), so the analysis can re-derive the draw from the census and refuse one that differs, which the card asks for. Under the lead's delegation of 2026-12-03 and the lead's words of 2026-12-23.

**Result.** The Python test checks both streams equal and re-derives the fixture's draw.

**Consequence.** The same rule serves any later judge check.
