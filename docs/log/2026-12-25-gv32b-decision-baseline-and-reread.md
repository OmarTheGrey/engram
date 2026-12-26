---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV32b
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/governance.ts
  - packages/server/src/governance.ts
  - packages/server/src/auth.ts
  - packages/server/src/keys.ts
  - packages/server/test/governance.test.ts
supersedes: none
---

**What.** A log's first governed open writes the policy head with no event, and its first membership reread every configured actor's head. After that an actor with no head is recorded as added, and one no file names as removed. A served surface rereads the key file at each request presenting a key, the subjects file at each request presenting a token, and both every 60 seconds, as the route's notes and the server's help say.

**Why.** An event at the first open would claim a change nobody made. Requests and a timer bound how long a change goes unrecorded, without a file watcher, which behaves differently on each operating system.

**Result.** A watch records only when its files differ from what it last recorded. A change undone between two rereads leaves no event; the notes say so.

**Consequence.** Card GV33's import records its own changes at once.
