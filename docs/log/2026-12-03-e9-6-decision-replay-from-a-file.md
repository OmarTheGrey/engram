---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.6
chapter: design
pillar: distill
hypothesis: none
evidence:
  - packages/view/src/procedures.ts
  - docs/decisions/0046-replay-validation-source.md
supersedes: none
---

**What.** The replay a reviewer admits with is the file the runner recorded, loaded into the page; the queue's validation record is what the log records, the counts and sha256 of the last presentation's reason.

**Why.** The log keeps no replay (ADR 0046, Consequences), and storing one is a schema change (rule 5) or a second store beside the log (ADR 0003). The design asked for records taken from events, not invented: events hold counts and the sha256 only.

**Result.** The page shows the per-task, per-seed outcomes of the file, the counts the plane derives, whether an event already judged that exact replay (sha256 match), and a note that the plane cannot verify the rewards.

**Consequence.** If wrong, the cost is a reviewer handling a file; a replay record in the log waits for a schema card.
