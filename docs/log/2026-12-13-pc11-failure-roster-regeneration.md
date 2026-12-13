---
date: 2026-12-13
author: claude-agent
type: failure
card: PC11
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/pilot_roster.py
  - research/configs/pilot-roster.json
supersedes: none
---

**What.** Two runs of the roster's derivation failed while it was rebuilt.

**Why.** A new helper named `models_file` was shadowed by a local variable of the same name in `listing_block` (TypeError: a path is not callable); and the rule generator, run twice, found the free rule already moved (KeyError).

**Result.** The helper was renamed `later_models`, and the generator now restores the committed config before it runs; the derivation checks clean, 11 entries, none unpinned.

**Consequence.** None.
