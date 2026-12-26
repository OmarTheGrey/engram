---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV34
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/auth.ts
  - packages/server/src/routes.ts
  - packages/core/src/plane/guard.ts
  - packages/core/src/plane/read-reason.ts
  - packages/server/test/audience.test.ts
supersedes: none
---

**What.** An audience id the server cannot resolve refuses the whole guard (400, exit 1) before anything is decided or recorded, in one sentence (`UNRESOLVED_AUDIENCE`) whichever id it was; every id is looked up, so the work does not stop at the first failure. The read event records the audience's distinct size and a digest of the sorted ids: HMAC-SHA256 under the log's digest key (`hmac-sha256:<key id>:<hex>`), the plain `sha256:` only on a log with none.

**Why.** The card's Decision field. Fail closed: guessing a member's rights would widen. The keyed digest lets two guards' audiences be compared without letting a log reader confirm a guessed audience by hashing guesses, which a plain hash of a few person ids would allow.

**Result.** The server test checks four unresolved shapes answer byte for byte alike and append no event.

**Consequence.** Cards GV16, GV36 and GV41 inherit both rules.
