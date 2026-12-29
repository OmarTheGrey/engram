---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV71
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - packages/server/test/sealed-delete-if.test.ts
supersedes: none
---

**What.** The workspace opener's sealing wrapper forwards the store's conditional delete, so under shredding a purge deletes only the record it refused.

**Why.** Without it the plane read the record again and then deleted it, and an outside edit between the two was lost.

**Result.** Over a real files store under `erasure.mode: shred`, an edit made as the delete takes the folder lock, or after its compare, stands; the purge is left to the next adoption, which refuses the edit with an event and leaves the file. The digest passes through as the plane holds it, of the opened record; the wrapper below turns it into the digest of the sealed one. The test file's 5 tests pass, 4 of which failed before.

**Consequence.** The purge is one step on the files and Letta stores under every erasure mode. No contract change.
