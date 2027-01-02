---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59t
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/scripts/admission.ts
  - packages/core/test/unit/policy/secrets.test.ts
  - docs/tasks/GV54.md
supersedes: none
---

**What.** The first mend of the admission test's verdict (card GV54, item 10) refused eight linear gitleaks rules in a row.

**Why.** It looked again by the clock until two looks agreed. A busy machine makes a long pass wait more often than a short one for as long as it is busy, so the looks agreed on the wrong verdict.

**Result.** Found by making the table again, which the item asks for; its own tests had passed. A rule over a limit by the clock is now refused only when it is over it in processor time, the time the thread ran. Made again, the table is the committed one byte for byte. The tests add such waits, past five time slices, as well as single stalls.

**Consequence.** A verdict that must not depend on the machine is not taken from waiting.
