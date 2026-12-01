---
date: 2026-12-01
author: claude-agent
type: failure
card: PC3
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/pilot_design.py
supersedes: none
---

**What.** A first run of the script wrote its output through a relative path from `research/`, which resolved outside the worktree, under the Downloads folder.

**Why.** The path climbed six levels where the scratch folder needed a different root.

**Result.** The file and the empty folders it made were removed, and every later run named absolute paths; nothing in the repository was touched.

**Consequence.** None.
