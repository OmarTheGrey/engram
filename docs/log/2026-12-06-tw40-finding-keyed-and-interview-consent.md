---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW40
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/consent-keyed.test.ts
  - packages/core/src/twin/slots.ts
  - packages/core/src/twin/interview.ts
supersedes: none
---

**What.** Card TW7's keyed write (`writeFact`) and card TW9's interview answer, after card TW61's content floor, meet a declared opt-out as any write does.

**Why.** The coordinator asked for a test of each inside a declared topic and a declared window.

**Result.** Four tests, passing on first run with no code change: by Dana and by her agent, a fact or an answer inside a declared topic is refused under `engram/write/consent`, its reason naming the opt-out and none of the words, nothing recorded; inside an Incognito window likewise, and the same fact or answer lands after it ends. Both paths reach `Plane.write`, where the declared rows are judged last.

**Consequence.** None.
