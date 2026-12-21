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

**What.** Three declarations and one rule, following the coordinator's decisions:
- protect_trusted's decision, which counts a withheld item, is declared kept under eviction-choice for the write answer's fields, its reason pinned to the gate's clauses.
- POST /retain's events and POST /events' events are declared kept, each event pinned to the asker's own acts with no free field.
- They are also declared reworded without the option, where core keeps the detail.
- The timeline rule: it shows no event of a withheld item except the asker's own acts. Its own allowed eviction or retirement is shown with the id null.

**Why.** Hiding the asker's own refused act naming an id would tell that id apart from an unknown one, which is an oracle the property found when I first hid every such event.

**Result.** Every eviction-choice entry is used by some variant, and a log with no withhold is byte for byte as before.

**Consequence.** A new event field must be added to the pinned shape.
