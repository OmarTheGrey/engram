---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV53
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/contract.ts
  - packages/server/src/routes.ts
  - packages/cli/src/tools/local.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** `engram serve` states its durability mode on GET /viewer, an optional field, rather than on POST /guard/stats.

**Why.** Card GV6's final review offered either. The statistics route is refused under `--noninterference` because it counts every asker's guards; the mode is a setting of the server, the same for every asker and for both logs of a pair, so it belongs where any client may read it, and GV31's selector test classes it as a setting no log's content sets. Doctor over `--server` passes the check naming the mode, or leaves it skipped for an older server. Under the lead's delegation of 2026-12-03: "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me".

**Result.** Absent from a workspace over a log its caller opened.

**Consequence.** An agent can check the mode before relying on a commit.
