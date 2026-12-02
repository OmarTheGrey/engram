---
date: 2026-12-02
author: claude-agent
type: change
card: README
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - README.md
  - node scripts/check-claims.ts
  - node scripts/check-prose.ts
supersedes: none
---

**What.** README.md rewritten as what Engram is and how to get in: features grouped as the code is, getting started, six screenshots and the recording, research status, links.

**Why.** The README of 2026-11-26 was a dated status report missing what merged since (erasure and its receipt, the operator key, approvals, consent, policy tests, audit reports).

**Result.** Each feature was checked against main 109a4649's code and its tier in `docs/research/claims.md`; opt-in and unbuilt parts are said so. The first loop ran as written in a temporary folder (`ENGRAM_OFFLINE=1`, HOME inside it): write, read and explain exit 0; bob's read returns nothing; bob's write exits 1 (`engram/write/membership`); who-can-read 0; log verify 3 (UNSIGNED). `check-claims.ts` and `check-prose.ts` pass; 108 relative links and anchors resolve.

**Consequence.** The package READMEs stay as they were.
