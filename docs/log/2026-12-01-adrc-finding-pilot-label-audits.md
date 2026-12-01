---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/results/h1-pilot-design.json
  - docs/decisions/0015-evaluation-protocol.md
  - docs/tasks/PC7.md
supersedes: none
---

**What.** The pilot design names no LongMemEval or tau2 label audit before H2's or H5's pilot.

**Why.** ADR 0015 and the pre-registration require a 50-item label audit per benchmark before any run; the lead's answer 3 of 2026-12-01 kept the audit for GateMem and MEM-INV-Bench only.

**Result.** H2's preconditions in the design do not include one; tau2 has no audit kit.

**Consequence.** Question 3 for the lead (`docs/decisions/consistency.md`).
