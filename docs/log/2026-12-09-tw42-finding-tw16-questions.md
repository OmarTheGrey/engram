---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW42
chapter: design
pillar: distill
hypothesis: none
evidence:
  - packages/core/src/plane/ask.ts
  - packages/core/src/distill/person-content.ts
supersedes: none
---

**What.** Card TW16 records a colleague's question to a person as an episodic candidate of kind `external` in the person scope, its provenance actor the colleague. The check compared every non-procedural, unretired item of the scope, so a colleague could plant a question that copied a procedure's text and block its admission, words the person never said.

**Why.** The review read the check beside card TW16.

**Result.** `comparedWith` skips an `external` item whose provenance actor is not the person; the person's own external item, and their agent's model notes, are still compared. Unit tests cover both sides.

**Consequence.** Only the person's own content holds a procedure back.
