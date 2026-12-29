---
date: 2026-12-29
author: claude-orchestrator
type: decision
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/findings.ts
  - packages/core/test/property/whole-log-answers.test.ts
supersedes: none
---

**What.** A person who linted a colleague's scope is still shown the finding their lint made after the item is withheld and its owner lints again. The code before showed none.

**Why.** The code before let the owner's later finding, which the person may not see, take the place of the person's own.

**Result.** Kept as the new code has it. The person's own lint event is on their timeline either way, and the list now says what the timeline does, by the item's id and without the item. That a later lint happened is not told; before, the finding's disappearance told it.

**Consequence.** A test holds both answers beside each other, so the difference is stated and not found.
