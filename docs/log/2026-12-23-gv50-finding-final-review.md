---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - packages/cli/src/tools/workspace.ts
  - packages/cli/test/mcp-cli-tools.test.ts
  - docs/log/2026-12-23-gv50-change-review-fixes.md
supersedes: none
---

**What.** The final review's open points. (1) A probe showed `memory_erase` refusing a change between confirm and act (`engram/delegated/stale`, store untouched), but committed tests cover only plan to confirm; add it to `mcp-cli-tools.test.ts`. (2) `offboard.ts`'s delegated plan check runs before the transaction appending the begun event, so a second handle may commit an item then erased unplanned; check inside it. (3) `workspace.ts` asks the person even when no plan was fetched, and a throw from the ask leaves the claimed receipt file; refuse first, and release it. (4) The review-fixes entry's "SQLite and embedded Postgres" holds only for the core test.

**Why.** The independent final review.

**Result.** Its blocking finding is closed; registered bytes unchanged. Under load the cli project had 6 timeouts in 5 files (tui/twin, hook, doctor-review, tui/parity, doctor); alone all passed (95 passed, 6 skipped).

**Consequence.** A later hardening card takes (1) to (3).
