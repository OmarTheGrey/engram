---
date: 2026-12-01
author: claude-agent
type: finding
card: PC4
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/scripts/consolidate_log.py
  - docs/log/2026-12-01-pc4-change-thesis-drafts-regenerate.md
  - research/thesis/drafts/design.md
  - "make thesis"
supersedes: none
---

**What.** `make thesis` failed on main at #183, so the committed thesis drafts could not be regenerated and still dated from #129.

**Why.** Card PC4's phrasing check reads the drafts, and one draft sentence, from the Gate D answers entry, stated store independence above its tier.

**Result.** The consolidation refused nine measurement entries: seven of 2026-11-28 (cards E1.7, E2.15, E2.17, E2.19, E2.21) and two of card E8.8 of 2026-12-01, twelve problems in all. Each named its config only inside a command, not as a path under `research/configs/`, and three named no results file. The check's first version let the draft sentence stand by an exemption; after the restatements of the companion change entry the drafts regenerate, the check reported the exemption as matching nothing, and it was removed.

**Consequence.** A measurement entry names its config as a path, not only inside its command.
