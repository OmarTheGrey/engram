---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV62
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/label.ts
  - packages/core/test/unit/plane/label-kept.test.ts
  - packages/mcp/test/label-kept.test.ts
  - packages/cli/test/label-kept.test.ts
  - docs/tasks/GV62.md
supersedes: none
---

**What.** A new version that stated no label dropped the item's. Under a clearance policy a reader cleared to `normal` `general` then read a `sensitive` `health` item after a colleague's update.

**Why.** Card GV9 found it on 2026-12-23, when labels decided nothing. Card GV10 made them decide who reads on 2026-12-25 and left the rule to card GV11, not merged.

**Result.** Reached by `POST /items` and the SDK client, `engram write --file`, an interview answer in other words (command line, console, `twin_interview_answer`) and a store file whose label was edited out. Closed on each. The card's table holds every path run. No registered preset has labels.

**Consequence.** Still open until card GV11: anyone who may update an item may state a lower label; a replacement, a keyed profile write and a confirmed profile fact take none; a move loses what a default gave.
