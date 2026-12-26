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

**What.** Review finding B2: 5 wrong keys a second from a shared address made right keys not yet verified wait a median of 44 seconds, 4 of 40 still out after ten minutes; aimed at one known key id from other addresses, 113 seconds and 6 of 40.

**Why.** The attacker took each token as it came back. My decision entry had stated this as an open point; it was a lockout anyone could cause.

**Result.** Tests of ten minutes of that trickle failed first (on loopback all 40 holders were refused at their first try), then every holder got in at once: from a loopback proxy nobody named, for a known id from other addresses, and behind a named proxy.

**Consequence.** The new decision entry says who the client is and what remains.
