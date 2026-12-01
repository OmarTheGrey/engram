---
date: 2026-12-01
author: claude-agent
type: decision
card: X22
chapter: design
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/spend-cap.ts
  - packages/runner/scripts/run.ts
supersedes: docs/log/2026-12-01-x22-decision-which-runs-count.md
---

**What.** Every live session run records each paid call, converted to billed dollars at its endpoint, into `ENGRAM_SPEND_ROOT` (a file per host and run folder, appended as each call returns), and a capped run sums every ledger there. Under a cap the root is required: unset, relative or missing refuses, exit 2. Without a cap a live run records when the root is set.

**Why.** Review finding X22-2: each worktree has its own `.engram/runs`, so pilots in five worktrees could each spend the cap. Ledgers already converted need no other run's endpoint, and a replay replacing a run folder's usage.jsonl (X22-4) no longer touches the count: the keep-aside step is gone.

**Result.** Tests on two checkouts sharing a root, on shards, and on a resume.

**Consequence.** A live run made without the root is not counted; the operator sets it before the first live call.
