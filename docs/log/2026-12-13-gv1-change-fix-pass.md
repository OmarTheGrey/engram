---
date: 2026-12-13
author: claude-orchestrator
type: change
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/guard-route.test.ts
  - packages/core/test/property/guard.test.ts
  - packages/cli/test/guard.test.ts
  - docs/decisions/0066-whose-act-on-the-timeline.md
  - docs/tasks/GV1.md
supersedes: none
---

**What.** The fix pass closes the review's eight findings: (1) no stage timing in an asker's answer; (2) `filtered` documented; (3) the card's demonstration runs as written; (4) the guard property in `make test-invariants`; (5) the leakage entry superseded; (6) `engram mcp` runs the background loop, and `memory_guard` states the adoption's age in words; (7) the loop's stop bounded, its failures counted, printed and exported, its passes attested as the server's; (8) the otel test, a backlog line, the two 9,530 figures, `complete` a boolean. Rebased onto #321, no conflict.

**Why.** The independent review of 2026-12-13.

**Result.** Pilot-run code edited: `packages/server/src/routes.ts`, `contract.ts`, `workspace.ts`, `app.ts`, `export.ts`, `attest.ts`, `packages/core/src/export/otel.ts`, `plane/guard.ts`. Registered bytes: a plain read unchanged; the fixture replays made zero new calls; the leakage row reproduced byte for byte.

**Consequence.** Cards GV2, GV7, GV8, GV10, GV23 and GV31 carry a dated line.
