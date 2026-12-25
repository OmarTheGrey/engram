---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/admission.ts
  - packages/server/test/admission.test.ts
  - packages/core/test/unit/plane/overload.test.ts
  - packages/core/test/scale/log-1m.test.ts
  - packages/core/bench/guard-load.ts
  - research/scripts/guard_load.py
supersedes: none
---

**What.** Admission control of the served guard (`--guard-admission`): a queue with turns, a rate per actor, a wait bound. Wrong API keys limited before scrypt. The soak (`make guard-load`) with its unloaded replay and capacity model; the million-event test (`make test-scale`).

**Why.** ADR 0073, decisions 9 and 15: overload may answer less, never admit more.

**Result.** Pilot-run code edited: core's guard.ts, plane.ts and dogfood.ts (constants, one pure function), the server's app, routes, auth, keys, listen, contract, disclosure and guard-stats; the CLI; the MCP tools. Registered bytes: no registered run sets admission; the 19 fixture replays made no new call and GateMem's predictions keep their sha256 (9f24b09c).

**Consequence.** No migration, no MANIFEST row. The full soak and the million-event run are Backlog; both have run at smoke size only.
