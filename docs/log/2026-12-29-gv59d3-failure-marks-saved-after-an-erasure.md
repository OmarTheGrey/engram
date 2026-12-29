---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/store-marks.ts
  - packages/core/test/unit/plane/store-marks.test.ts
  - packages/core/test/property/invariants.test.ts
supersedes: none
---

**What.** The review of card GV59d3 found that marks naming erased items could be saved after the erasure had ended.

**Why.** A pass saves only over the marks it loaded. When the log held none, it had loaded none, and after an offboarding there were none again, so the two looked alike. A pass that had read a person's records before it kept their ids: 255 rows, three erased ids.

**Result.** An erasure now moves a count that a pass reads before it looks at the store and compares, under the log's lock, before it saves. A record under an erased id is never remembered at all. Both are tested on both backends, and the two-handle walk looks for erased ids in the marks.

**Consequence.** Nothing found is not proof that nothing happened. A guard that compares a state with itself needs something that only ever moves forward.
