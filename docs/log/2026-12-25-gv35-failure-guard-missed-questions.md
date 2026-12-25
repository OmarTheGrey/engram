---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/pi-package/profiles/session.json
  - packages/pi-package/test/unit/guard.test.ts
  - docs/dogfood.md
supersedes: none
---

**What.** Rehearsing the Knowledge dogfood's new guard step on a scratch home, `engram guard "when is the release branch cut"` returned nothing though a note said it. Pi under the Govern profile did the same for every prompt in a person's own words.

**Why.** Without the text index a guard matches by the store's own search, and the files store asks for every word of the question in the item. The card's tests asked in the note's own words, so none saw it; neither did the first review.

**Result.** A pi session under the profile asking "When does Dana usually do her deploys, please?" found nothing before and finds the fact now.

**Consequence.** A guard's demonstration asks a question as a person would.
