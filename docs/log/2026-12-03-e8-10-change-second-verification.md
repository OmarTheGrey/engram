---
date: 2026-12-03
author: claude-agent
type: change
card: E8.10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/visible.ts
  - packages/core/test/unit/diff.test.ts
  - packages/server/test/diff.test.ts
  - docs/tasks/backlog.md
supersedes: none
---

**What.** Second verification of card E8.10, findings V2-1 to V2-6. A move out is shown under the fixed rule id `engram/timeline/moved-out` and a fixed reason (`MOVED_OUT_ID`, `movedOutReason`). Tests: a guard-held move shows no guard's rule or reason; frank's move out has exactly the fixed rule and reason; a refused move is no move; `POST /events` pages a move out whose earlier version precedes the page. V2-5 and V2-6 are backlog rows.

**Why.** The write's own rule id could name a content guard's verdict on the moved version, or the destination's level; the reason replacement and the route's whole-log derivation had no test.

**Result.** The kept-rule, kept-reason and slice-first mutants each fail a test. Tracking refused events survives, equivalent today (no refused event carries an item); the refused-move test pins it.

**Consequence.** The leakage row's probes show no move out, so its bytes cannot change.
