---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV59t
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/twin.test.ts
  - packages/server/test/noninterference.test.ts
  - research/scripts/leakage.py
  - packages/core/test/db/single-byte.test.ts
  - docs/tasks/GV54.md
supersedes: none
---

**What.** Card GV54's items 11, 14, 17 and 18, and two tests more.

**Why.** They failed by the machine's load or by another worktree's files.

**Result.** The retire test looks at a temporary folder of its own while another retires in the shared one, and a terminal whose test has ended takes no more keys (14). The budget evictions' pairs of logs, each asked three times over, are made once; the two limits raised to 180 seconds are 30 again (17). The leakage row runs its suites in one worker and exits 1 when one failed (18). The guard harness has had a server of its own since card GV57 and took 52 of its 300 seconds in a whole run (11). `single-byte.test.ts`, whose database's drop waited three minutes on the shared server, has one too.

**Consequence.** No limit was raised and no assertion loosened.
