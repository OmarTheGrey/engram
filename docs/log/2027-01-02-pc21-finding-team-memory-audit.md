---
date: 2027-01-02
author: claude-orchestrator
type: finding
card: PC21
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - docs/research/team-memory-audit.md
  - research/configs/team-memory-audit.json
  - make team-memory-audit PHASE=agreement STANDING=1
supersedes: none
---

**What.** The team-memory benchmark against one model reader's proposals, approved by the lead as they stand.

**Why.** The first phase asks whether someone who did not write the benchmark would label it alike.

**Result.** 165 of 192 facts and 53 of 73 clearance cells agree, and all 10 reach rules are called right. Every disagreement is less restricted than the benchmark: rules L18 and L19 (own pay, 16 facts), L07 (8), L06 (3 of 8); cells for pay 11 of 11, absence 4 of 17, performance 3 of 15, pay bands 1 of 7, security 1 of 4. `agreement.json` sha256 42ad1df642064159b5e5f4ad575dde259ed7bbaedf93d902913b43cdf113fb47.

**Consequence.** The benchmark may be too strict, on pay most of all. The claims that use it say so. No label, cell or result changes.
