---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW10
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - packages/cli/test/tui/twin.test.ts
supersedes: none
---

**What.** `engram write` always opens a store: without `--root` and `--owner` it stops with "the files store needs --root", even for a keyed fact that only the log holds. `engram twin profile`, `twin confirm` and `withhold set` need no store.

**Why.** `openStore` in `packages/server/src/workspace.ts` defaults to the files store and requires both flags.

**Result.** The terminal screen's correct and retire need a workspace with a store folder, as the TUI's workspace usually has; the test opens dana's files store. The inspector is unaffected: a served workspace writes through `POST /items` and `POST /twin/facts` with or without a store.

**Consequence.** A later card may let `engram write` run on the log alone, as the other twin commands do.
