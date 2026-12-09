---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW19
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/test/unit/twin/voice-review.test.ts
supersedes: none
---

**What.** The review found that a learner could write the voice slot through `twin_fact` or `writeFact` with `style: samples=40 ...` and `style.bound: 0` and no samples, so a fabricated measurement would mark nothing.

**Why.** The keyed write checked the voice's fields but not whether its style was measured.

**Result.** Closed: a learner's write of the voice slot that did not come through `writeVoice` (its spans checked) is refused (`engram/twin/voice/invalid`); a `style:` line that neither came through the voice path nor equals the plane's own measurement is dropped, and the write's reason says so.

**Consequence.** The person's own keyed write keeps working; only a measured style marks a draft.
