---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
  - docs/decisions/0039-content-guards-at-the-write-gate.md
  - docs/decisions/0004-provenance-and-source-trust.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0049 gains an amendment (AM16): decision 5's premise that a screen-held item carries no grants holds only for model, compaction and external content, and by decision 5's own reason a screen-held item with a live grant keeps an independent reviewer.

**Why.** Pair G15: the screen reads `tool` and `document` content (ADR 0039), which may carry grants (ADR 0004 D4).

**Result.** ADRs 0004 and 0039 hold. The code checks live grants on guard holds only, finding F1.

**Consequence.** A follow-up of card E9.9 extends the check; the orchestrating session may overturn this reading.
