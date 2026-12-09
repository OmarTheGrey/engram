---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW16
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - packages/core/test/unit/plane/ask-owner.test.ts
supersedes: none
---

**What.** Offboarding erases every question the leaver asked, in whatever person scope it stands, as it erases the leaver's own scope: deleted from the projection, its log copies redacted, one erase event naming the question's own scope.

**Why.** The card's Risks paragraph names card TW29 for this, but its step 1 asks for a case in which no question of an offboarded asker is readable by anyone, and TW29 is not built. The plan's rule 10: what a card stores about a person is erased with the person.

**Result.** Found from the projection read at the mark (an item with the ask's ref whose provenance names the leaver, then the log's mark), so an offboarding of a log with no question asks the log nothing more: `consent-counts.test.ts`'s statement count is unchanged.

**Consequence.** TW29 generalises it.
