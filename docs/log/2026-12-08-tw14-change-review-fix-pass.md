---
date: 2026-12-08
author: claude-orchestrator
type: change
card: TW14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/disclosures.ts
  - packages/core/test/unit/plane/disclosures.test.ts
  - packages/view/src/disclosures.ts
  - packages/ui/src/Disclosures.tsx
  - docs/decisions/0063-the-employee-twin.md
supersedes: none
---

**What.** The review fix pass closed: F1 (blocking), the grant an item's record names is now the reader's own; F2, an empty record no longer says nobody read anything; the ADR note, ADR 0063 now carries an amendment naming how decision 10 is narrowed, pointing at ADR 0034's and ADR 0047's amendments and rows G35, R12 and I13; and the lane note, each inspector lane names the grants its reader was told under ("grant to person:sam").

**Why.** The independent review of card TW14.

**Result.** F1's test (two grants, the reader's second) failed first and passes: the record names Sam's grant, held after Alex's is removed, removed after Sam's. The empty line is `DISCLOSURE_EMPTY`; the view and e2e tests pin the new words.

Pilot-run code edited: `packages/core/src/plane/disclosures.ts` only (no path a registered run reaches).

Registered bytes: unchanged; the leakage row was rerun by its script.

**Consequence.** None beyond the card.
