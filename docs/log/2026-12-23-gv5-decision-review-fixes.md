---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV5
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/text-index.ts
  - packages/core/src/crypto/sealed.ts
  - packages/core/src/plane/read-reason.ts
supersedes: none
---

**What.** Three choices in the review's fixes. Recency in the fetch's order is valid_from, not the last event's seq. A sealed item is judged without a statement: a person scope on a handle holding a key provider counts as sealed, so a person item stored in the clear on such a handle is also explained by places. The fetch cut is stated in the read reason, not in memory_guard's text.

**Why.** The ranking's recency component is judged by valid_from, so the cut agrees with the order that follows it, with no new column and no extra write statement (seq would need one per event). Asking `item_text_rows` per shown item would add a statement to the guard path for no gain in safety. The route answers no reason, and a new field belongs with card GV7's recall knob.

**Result.** Taken under the lead's delegation.

**Consequence.** Card GV7 may surface the cut.
