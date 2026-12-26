---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/auth.ts
  - packages/server/src/keys.ts
  - packages/server/test/audience.test.ts
supersedes: none
---

**What.** The second review: each audience id was resolved by a call of its own, which read the key file's size and time and scanned every key. The review measured about 4 ms for 100 ids and 41 ms for 1,000 against 1,501 keys, before the guard starts, so no deadline covers it. A key file replaced meanwhile could answer half the audience from each version.

**Why.** The directory's interface took one id.

**Result.** It takes the whole set: one pass over one version of the file, whichever id fails. A test counts one call for 52 ids, where it was 52. A thousand ids are now one scan. The time was not measured again: no latency measurement this round.

**Consequence.** Resolving stays outside `deadline_ms`, as authenticating the request does; architecture.md says so.
