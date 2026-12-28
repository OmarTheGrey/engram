---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV68
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/cut.ts
supersedes: none
---

**What.** Two things a check of cut files alone does not show.

**Why.** Both came up in the card's tests and review.

**Result.** First, the parts of a seal given without the log verify although later parts are missing. A part's file says that others follow, so the check now notes it when the last file given is a part; how many are missing only the log shows. Second, an unknown key added to an event entry's `data`, or to a file's header, goes unnoticed. It was so before the card. The live log's own check compares the entry's keys, no reader uses an unknown one, and no content, actor, time or decision can be changed this way.

**Consequence.** The first is a note, not a failure. A strict key check on files is a small change for another card.
