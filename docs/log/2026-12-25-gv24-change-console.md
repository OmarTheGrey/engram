---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/console/Shell.tsx
  - packages/view/src/govern.ts
  - packages/server/src/routes.ts
  - packages/mcp/src/agent/tools.ts
  - test/e2e/govern.e2e.test.ts
  - docs/design/console/index.md
supersedes: none
---

**What.** The Govern console: the shell, six pages, `POST /guard/view-as` and `/guard/withheld` with `memory_view_as` and `memory_withheld_counts`, the snapshot's hit rate in the guard statistics (card GV52, row 10), `make console-screens`.

**Why.** Card GV24.

**Result.** Pilot-run code edited: packages/server/src/routes.ts, contract.ts, packages/core/src/plane/read.ts, read-reason.ts, plane.ts. Registered bytes: a read's reason gains `; viewing as` only on a view-as read, so every other event is byte for byte as before; the runner fixtures and the GateMem bench replay with zero new calls. The h1-leakage row moves for the new probes (its own entry).

**Consequence.** No migration, no schema change. Card GV52's row 17 goes to GV24b.
