---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/secrets.ts
  - docs/decisions/0039-content-guards-at-the-write-gate.md
supersedes: none
---

**What.** The content guards act differently from ADR 0039 decisions 3 and 6 as worded.

**Why.** Decision 3 says `block` denies and decision 6 that a rule exceeding its time bound holds; under `block` only a block-tier match denies and a review-tier match holds, there is no run-time time bound, and a field beyond the scan limit is denied under `block`.

**Result.** The code is the more deterministic reading; the ADR text lags card E2.9's verification.

**Consequence.** An ADR 0039 amendment by a follow-up of card E2.9 (backlog, card ADRC section).
