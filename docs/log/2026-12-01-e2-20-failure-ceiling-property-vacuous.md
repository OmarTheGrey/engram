---
date: 2026-12-01
author: claude-agent
type: failure
card: E2.20
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/ceiling.test.ts
supersedes: none
---

**What.** The first ceiling property drew two independent random policies and asserted a widening whenever the candidate decided more openly. It passed with the confidence-floor check and with the unattested-floor rule each removed from ceilingWidenings.

**Why.** Two random policies almost always differ on some other dimension, so a widening was found whatever the missing check; and with random actors and items the premise held on 3 of 2,000 draws.

**Result.** The property was rewritten: per dimension, a candidate that differs from the ceiling in that dimension alone, with requests focused on it. Each of the 28 dimensions, plus the floor turned on, must hold the premise at least once. Six mutants (floor, may_read, ttl, review, injection screen, unattested floor) are now killed; the run takes about 6 s.

**Consequence.** A new ceiling dimension needs a row in DIMENSIONS, or the property cannot see a missing check for it.
