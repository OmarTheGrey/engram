---
date: 2026-12-07
author: claude-orchestrator
type: finding
card: TW11
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts\n  - packages/core/test/unit/plane/withhold-side-doors.test.ts\n  - packages/server/test/withhold.test.ts\nsupersedes: none
---

**What.** The review (F2, blocking): a paused twin still answered the ask from shared scopes. The ask reads with owner equal to the person, so an active team item she owns was evidence. TW11's ask test passed only because twin.yaml holds team writes as candidates.

**Why.** The pause covered the person scope only, as a withhold does.

**Result.** A read narrowed to an owner leaves out every item that owner holds while their pause is in force. `twinEvidence` and `POST /twin/ask` answer as for `person:nobody`, in text, shape and the asker's events, under a policy with `requires_review` off. A plain read of the team item still returns it. Both tests fail without the change.

**Consequence.** A pause is the twin's, not the scope's.
