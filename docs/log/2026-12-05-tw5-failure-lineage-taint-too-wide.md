---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW5
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
supersedes: none
---

**What.** The fix pass's first run of the second generator failed on its own judge.

**Why.** The judge tainted any item whose lineage named an item holding the agent's words.

**Result.** At SQLite seed -1691892064, path 94:2:1:1:5:4:4:10:10:13:14:14:14:17:16:17:17:17:9:9:9:10:10:11:11: Dana wrote a successor to her agent's accepted import (card L6's lineage), HR widened it into the role and Lee read it. The successor holds Dana's own words, so the read is no leak; taint now follows the words and a promotion's new version only.

**Consequence.** None.
