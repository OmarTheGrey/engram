---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: TW13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0068-ask-the-twin-as-the-asker.md
  - packages/core/src/plane/read-reason.ts
  - packages/core/src/plane/twin.ts
supersedes: none
---

**What.** Every ask's logged read reason ends `; asked of <person>` (`ReadWithin.logOwner`), evidence or refused; `shownReadReason` drops the clause, and `twinAsksOf` lists a person's asks from the log with the trimmed reason. Decided by the orchestrating session under the lead's delegation (review finding 1).

**Why.** A refused ask returns no item and its event named no one, so card TW14 could never show the person that someone asked, against ADR 0063 decision 8 and the ADR's own Alternatives line.

**Result.** The asker's answer, its event and every event it may see are unchanged and still alike for an existing and a missing person; the question is not logged (`packages/core/test/unit/plane/twin.test.ts`). Rejected: naming the person in the shown reason or in `item_id`, which the asker would see.

**Consequence.** Card TW14 decides who may read the list, showing the trimmed reason only.
