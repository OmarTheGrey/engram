---
date: 2026-12-01
author: claude-agent
type: change
card: PC4
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/log/2026-12-01-pc4-measurement-restated-rd2-guard-rows.md
  - docs/log/2026-12-01-pc4-measurement-restated-rd2-leakage-refuse-vacuous.md
  - research/tests/test_consolidate.py
  - research/thesis/drafts/results.md
  - "make thesis"
supersedes: none
---

**What.** Two measurement entries of card RD2, merged on main in #185 after this card's first fix, are restated as the nine before them were: bodies unchanged, each results file's config added as a path.

**Why.** After merging main, `make thesis` failed again on them (each named its config only inside a command, or not at all), and `test_the_repository_log_consolidates`, added by this card, failed with it, as it is meant to.

**Result.** The guard-rows entry gains the configs of the trace replay, the audit report, the erasure residue, the crosswalk and GateMem's reach; the leakage entry gains `research/configs/leakage.json`. `make thesis` writes all ten drafts, twice byte for byte.

**Consequence.** Until convention rule 3's config path is checked at the PR gate, a card adding a measurement entry should run `make thesis`.
