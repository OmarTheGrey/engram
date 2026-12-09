---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW15
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/tag/src/twin.ts
  - docs/absorbed.md
supersedes: none
---

**What.** OpenExecutive's disclosure rule (Apache-2.0, `delegation/disclosure.py` at ac731e3a) is ported stricter: its two per-person switches become one owner switch, `ownerHidesLabel`, honoured only on an answer addressed to the owner alone; a reviewed answer keeps a label that says "Dana reviewed it before it was sent" and names the review event in the stamp; the label opens the text, never twice.

**Why.** ADR 0063 decision 9: the label cannot be turned off for anything that leaves the owner. OpenExecutive puts its line last and lets a person drop it from approved sends; Article 50(5) asks for the information at the first interaction, and DigitalMe labels the start of each message.

**Result.** The stamp builder refuses an unlabelled stamp to any other audience; the test asks for the switch on answers to Sam and gets the label each time.

**Consequence.** Card TW18's release supplies the review event.
