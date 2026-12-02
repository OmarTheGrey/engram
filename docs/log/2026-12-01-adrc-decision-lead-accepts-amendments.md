---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/tasks/lead-decisions.md
  - docs/decisions/README.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** The lead accepted all twenty-five amendments card ADRC listed as awaiting acceptance ("Accept them all"), across ADRs 0004, 0007, 0008, 0009, 0010, 0013, 0014, 0018, 0021, 0022, 0025, 0027, 0028 and 0038.

**Why.** Card ADRC's question 1: each described merged, tested behaviour while its file still said proposed, and the index said only one amendment awaited the lead.

**Result.** Each amendment carries a dated acceptance line; ADR 0022's Status line and index row now say card E8.17's amendment is accepted; the index prose lists the twenty-five; card ADRC's amendments to ADRs 0007, 0010 and 0022 state that they now rest on accepted text.

**Consequence.** No amendment in `docs/decisions/` awaits the lead.
