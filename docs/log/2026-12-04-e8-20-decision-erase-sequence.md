---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/erase.ts
  - packages/cli/src/erase.ts
  - packages/cli/test/erase.test.ts
supersedes: none
---

**What.** The offboarding's sequence (the chain verified and the wrapped keys' digests read before the plane offboards, then the receipt's statement, then the reclaim) moved from `packages/cli/src/erase.ts` to `packages/server/src/erase.ts`, which `engram erase` and `POST /erase` both call. The statement is signed by the caller.

**Why.** One sequence keeps findings E9.14-4, E9.14-6 and E914V-1 true on both paths. The operator's private key never travels in a request: the route answers the statement unsigned, and verify-receipt rereads the log and the store, so a false statement fails there.

**Result.** Every test of `packages/cli/test/erase.test.ts` passes unchanged (19); the signature check moved to the server and the CLI re-exports it.

**Consequence.** `engram erase` itself stays on this machine for now (backlog row).
