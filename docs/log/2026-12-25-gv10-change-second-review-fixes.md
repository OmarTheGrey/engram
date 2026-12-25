---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/architecture.md
  - scripts/check-prose.ts
  - packages/server/test/leakage.test.ts
  - packages/cli/src/registry.ts
  - packages/cli/src/commands.ts
  - packages/core/src/items.ts
  - packages/core/test/unit/policy/clearance.test.ts
supersedes: none
---

**What.** The second review's findings closed. Blocking: the doubled middle dots in `docs/architecture.md` restored from the base, and `make lint-docs` now refuses prose encoded twice. Non-blocking: the leak suite's explain-absent probe with a purpose and a test tying probes to every route that takes one; `engram explain --absent --purpose`; card GV3's oracle reads given clearance at reach; `columnRows`' orphaned comment moved back to it.

**Why.** Independent review of card GV10, round two.

**Result.** Each had a failing test first. Pilot-run code edited: `items.ts` (the oracle seam's branches only, which no pilot reaches). Registered bytes: h1-leakage moved by the added probes alone (its measurement entry); presets set no clearance; the read path's production statements are unchanged.

**Consequence.** Every explain-absent surface takes the purpose, and the docs gate now catches an encoding slip in prose.
