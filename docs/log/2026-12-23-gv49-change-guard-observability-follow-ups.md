---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/guard-stats.ts
  - packages/server/src/export.ts
  - packages/cli/src/serve.ts
  - packages/server/test/guard-spans.test.ts
  - packages/cli/test/export.test.ts
  - fixtures/guard-stats/slo-agreement.json
  - research/tests/test_guard_stats_slo.py
supersedes: none
---

**What.** Card GV23's re-review closed: the unread `released` and `complete` removed; two guards in one turn tested; the annotation race closed by construction and tested; the SLO fixture with its bounds, floors, a too-few case and a budget whose limits fall inside buckets, both sides checking every verdict; `engram serve` ends its export on every exit, the adoption stopped and every event since the last flush sent. `POST /guard`'s summary no longer claims stage times.

**Why.** The lead, 2026-12-23: make the whole product perfect.

**Result.** Pilot-run code edited: `packages/server/src/routes.ts`. Registered bytes: unmoved; the 14 fixture replays made 0 new calls and gatemem's predictions kept sha256 9f24b09c.

**Consequence.** None left open.
