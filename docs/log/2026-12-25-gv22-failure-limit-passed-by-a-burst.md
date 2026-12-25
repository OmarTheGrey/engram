---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/keys.ts
  - packages/server/test/admission.test.ts
supersedes: none
---

**What.** The first wrong-key limit read its count before the hash and moved it after. scrypt runs off the event loop, so 40 wrong keys sent at once all passed a limit of 10 and ran 40 hashes. It also counted failed tokens per address, which behind a proxy let one client lock out every token's holder.

**Why.** The first tests sent keys one after another, where the count is always current.

**Result.** Tests of a burst failed first (40 hashes for 10, 15 for 1), then passed: an attempt takes its place before its hash and is given back when the key was right, requests arriving with one key share one hash, and tokens are not limited.

**Consequence.** A limit in front of asynchronous work is tested with concurrent calls.
