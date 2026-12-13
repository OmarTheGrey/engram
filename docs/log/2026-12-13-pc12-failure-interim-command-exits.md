---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC12
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/scripts/interim.ts
  - Makefile
supersedes: none
---
**What.** The review reported a listing-seam refusal from the interim command exiting 1, not 2; the command recorded an operator's go before the endpoint check, so a refused resume kept a go; and the Makefile did not forward MODEL, so it was silently ignored.

**Why.** The go was written where the resume was parsed, and the Makefile target was written without the flag the script refuses.

**Result.** The go is written once every check has passed; MODEL is forwarded and refused; a test holds the seam's refusal at exit 2.

**Consequence.** None.
