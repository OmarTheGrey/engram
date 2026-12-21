---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV31
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/core/src/visible.ts
supersedes: none
---

**What.** Following the coordinator's decisions:
- protect_trusted's decision counts a withheld item. It is declared kept under eviction-choice on the write answer's fields, with its reason pinned to the gate's clauses.
- The events in POST /retain and POST /events are declared kept, each pinned to the asker's own acts, and declared reworded without the option.
- The timeline shows no event of a withheld item except the asker's own acts. Its own allowed eviction or retirement is shown with the id null.

**Why.** Hiding the asker's own refused act that names an id would tell that id apart from an unknown one. The property found this oracle when I first hid every such event.

**Result.** Every eviction-choice entry is used by some variant. A log with no withhold is byte for byte as before.

**Consequence.** A new event field must join the pinned shape.
