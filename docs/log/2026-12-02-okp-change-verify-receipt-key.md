---
date: 2026-12-02
author: claude-agent
type: change
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
  - packages/cli/test/erase.test.ts
supersedes: none
---

**What.** `engram verify-receipt` loads the operator key `ENGRAM_OPERATOR_KEY` names when the log holds a wrapped key or the policy shreds, refuses one the log's keys were rotated away from, passes it to the verifier, and rereads the store in its sealing wrapper; `engram erase` already had it through the shared opener, and both registry entries name the variable.

**Why.** Card E9.14's finding E9.14-10 and its backlog row: verify-receipt passed no provider, so a digest key held wrapped left the subject unchecked.

**Result.** A CLI test erases under shred with a receipt: without the key the erase fails closed with the variable named; with it the subject checks ok and `targets` is ok; without it at verification the subject is unchecked. Dropping the provider or the store's wrapper each fails it.

**Consequence.** The backlog row is closed.
