---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/approval-fill.ts
  - packages/server/test/approval-fill.test.ts
supersedes: none
---

**What.** One event of an edited log whose body was the JSON `null` would have stopped the fill of the approval queue's tables, and with it every command that opens the log.

**Why.** The fill passed over a text that is no JSON, not one that is JSON and no object. A command filled as it opened the log and let any error through, a full disk too.

**Result.** Neither is passed on. An event that is no object is passed over, and a fill that fails leaves the log open and the queue read from the events.

**Consequence.** The log's own check still names the edited event.
