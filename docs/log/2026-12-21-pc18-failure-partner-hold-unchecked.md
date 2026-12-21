---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: H2
evidence:
  - research/analysis/partner.py
  - research/tests/test_analysis.py
supersedes: none
---

**What.** `read_partner` accepted a partner result written with `--no-freeze` (`held_to` null), one written under a deviation without saying so, and one with no freeze block at all, so Holm over H1, H2 and H4 could read a p-value computed by code the freeze never held.

**Why.** It checked the partner file's sha256 against its MANIFEST row and its `statistics`, and nothing of the freeze the partner ran under.

**Result.** The partner's `freeze.held_to` must equal this run's, and with a milestone so must its record of the milestone file's sha256; a result with no freeze block is refused. The partner block now records the p-value, the file's sha256, its hold, its milestone file's sha256 and its deviation. Seven tests, failing on the old code.

**Consequence.** Regenerating one table now moves the other's bytes when the other is rerun, since the sha256 read is recorded.
