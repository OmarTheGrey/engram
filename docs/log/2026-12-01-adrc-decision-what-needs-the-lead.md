---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/consistency.md
  - docs/tasks/ADRC.md
supersedes: none
---

**What.** Card ADRC amended an ADR only where an answer of the lead or an item decided under the lead's delegation had already settled the contradiction; a resolution that would change a decision of the lead's with nothing settling it became a question.

**Why.** The card forbids editing a lead-decided ADR's meaning, and an amendment must not read as a new decision.

**Result.** Seventeen amendments, each citing what settled it; four questions, among them the kit's source (pair R3, two answers of the lead that disagree) and the pending amendments.

**Consequence.** Each amendment ends "Recorded by card ADRC"; the lead may overturn any.
