---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/admission.ts
  - packages/server/src/keys.ts
  - packages/server/test/key-limits.test.ts
supersedes: none
---

**What.** Review finding B1: 60 distinct right keys sent at once from one address to a fresh key store gave 30 let in and 30 refused with 429.

**Why.** An attempt took its token before its hash, so a hash still running counted as a wrong key. Behind the TLS proxy ADR 0042 requires, 60 clients starting together are one address.

**Result.** The test failed first with those figures. Now only a key that failed counts; a key that would be refused only for hashes still running waits for one to end. All 60 get in, and a burst of 40 wrong keys for one id still runs 10 hashes.

**Consequence.** A limit counts outcomes; work in progress is waited for.
