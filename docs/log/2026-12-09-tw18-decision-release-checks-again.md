---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW18
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/hold.ts
supersedes: none
---

**What.** A release checks the held prose again with card TW17's `checkReply` against the ask's evidence as it stands at the release, and delivers nothing (`engram/hold/evidence`) unless the text and the cited items are what were held. The held record keeps its checked prose (`reply`) and the marks that held it (`held_by`), fields present on mark-held records only.

**Why.** The owner may review days later: a cited item withheld, retired, changed or no longer granted since must not leave in the owner's name.

**Result.** A withheld cited item refuses the release. An answer the write gate held (a guard, a review rule) kept no checked prose, so it is edited (checked then) or declined.

**Consequence.** An owner who wants to send changed evidence edits the answer.
