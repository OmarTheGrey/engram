---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/visible.ts
  - packages/server/src/workspace.ts
  - packages/server/src/keys.ts
  - packages/server/src/routes.ts
  - packages/server/src/guard-stats.ts
  - packages/cli/src/commands.ts
supersedes: none
---

**What.** Both blocking findings of the review closed (their failure entries), and its smaller points: the history's notes name the recorder to an auditor only; the guard statistics no longer say there is no reach epoch; the key and subjects files' stamp is taken before they load, so an edit during the load is found at the next check.

**Why.** The review of head 209cb6b38.

**Result.** Each has a test that failed first, except the statistics' wording. The two scenarios were run again through a real `engram serve` and the CLI.

Pilot-run code edited: `visible.ts`, `audit/report.ts` (a comment).

Registered bytes: unchanged; the rule reads only an event no research handle records. The fixtures were replayed (PR.md).

**Consequence.** Left: the history's search reads every gate event's body, so its cost grows with the log; it is off the guard path.
