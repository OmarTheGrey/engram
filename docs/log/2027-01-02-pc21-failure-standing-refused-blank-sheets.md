---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: PC21
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/scripts/label_audit_agreement.py
  - research/scripts/team_memory_audit.py
  - research/tests/test_label_audit.py
supersedes: none
---

**What.** `--standing` refused the kit it was written for.

**Why.** The kit draws every member's sheet blank. The script took a sheet that exists as one that is in, so the other two members' blank sheets stopped it; its test had deleted them first. The team-memory audit had no such mode, and its report named a model-proposed sheet in no rule.

**Result.** A sheet left wholly blank is now not in, and one begun is still refused; both audits have the mode, tested with the blank sheets in place. The figures are byte for byte those of the lead's sheets alone.

**Consequence.** Nothing more.
