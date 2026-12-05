---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW40
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0052-consent-declaration-and-topic-matching.md
  - docs/decisions/0065-the-employee-twin-reopened.md
  - docs/log/2026-12-05-tw40-change-consent-declared.md
supersedes: none
---

**What.** The review's F11: the amendment called lifting an opt-out a fifth act an agent cannot finish alone, where ADR 0065's decision 8 and the plan's section 9 already name five; the change entry's account of registered bytes named no rows or hashes and did not say six rows were not completed at first; and it did not list the edit to `dogfood.ts`.

**Why.** Each account must match the record it cites.

**Result.** The amendment says sixth; ADR 0065 gains an amendment adding it to decision 8's list; the change entry names the rows, their hashes and the six rows first left unrun, and lists `dogfood.ts` among the pilot-run code edited.

**Consequence.** Closed.
