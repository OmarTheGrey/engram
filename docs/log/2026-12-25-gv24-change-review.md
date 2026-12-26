---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/design/govern-console.md
  - docs/tasks/GV24b.md
  - docs/tasks/GV24e.md
  - packages/cli/test/console-coverage.test.ts
  - packages/view/src/words.ts
  - packages/server/test/leakage.test.ts
supersedes: none
---

**What.** Beside its eleven findings, each a failure entry: the overview leads with writes; every page has a title, an as-of time and a Refresh; times read as written, the exact UTC on hover and focus; routes in a details block; no card or decision number in a page's words; one limit per percentile for the served time; reasons in full; no pills.

**Why.** The independent review of card GV24.

**Result.** Every route, MCP tool and command has a row in the gap matrix, and a test fails without one. GV24e holds what no part covered. The leakage case that passed its limit is one case per probe actor, no comparison lost.

**Consequence.** The procedures browser test expects the refusal without its record's number; the statistics' note on the reach epoch, false since card GV4, is corrected. Pilot-run code edited: items.ts and read.ts, on view as's path alone.
