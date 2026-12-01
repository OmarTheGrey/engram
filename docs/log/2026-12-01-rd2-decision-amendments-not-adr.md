---
date: 2026-12-01
author: claude-agent
type: decision
card: RD2
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0007-write-gate-and-source-isolation.md
  - docs/decisions/0009-retrieval-explanations.md
  - docs/decisions/0027-http-contract-client-and-inspector.md
supersedes: none
---

**What.** The card amends ADRs 0007, 0009 and 0027 with dated sections instead of drafting a new ADR.

**Why.** Each change narrows what one accepted decision lets an answer show (the erased-id rule, D5's refusal and counts, the explain status); none makes an architectural choice another card could make differently, and ADR 0047's rule is applied, not changed.

**Result.** Three amendment sections, each drafted for acceptance under the lead's delegation.

**Consequence.** No ADR number is needed at merge.
