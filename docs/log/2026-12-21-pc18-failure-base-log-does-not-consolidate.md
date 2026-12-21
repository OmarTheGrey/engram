---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_consolidate.py
  - docs/log/2026-12-14-gv3-measurement-mutation-audit-row.md
supersedes: none
---

**What.** After the rebase onto origin/post-dogfood 7f1f647e3, the full research run failed one test, `test_the_repository_log_consolidates`: `docs/log/2026-12-14-gv3-measurement-mutation-audit-row.md: measurement needs a config under research/configs/`. The other 1,930 passed.

**Why.** The entry came with card GV3's merge; its evidence names the result and the MANIFEST but no config. The consolidation of the base's own tree, without this card's changes, fails the same way.

**Result.** Not fixed here: entries are immutable and the correction, a superseding entry naming the row's config, belongs to card GV3.

**Consequence.** Reported to the orchestrating session; `make thesis` fails on the base until it is fixed.
