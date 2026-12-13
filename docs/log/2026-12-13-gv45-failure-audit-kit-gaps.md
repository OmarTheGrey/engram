---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV45
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/scripts/team_memory_audit.py
  - research/tests/test_team_memory_audit.py
supersedes: none
---

**What.** The audit kit did not freeze phase-1 answers, shared one folder for every reader's keys, allowed one person to read blind and review a model, and treated 200 facts from 25 rules as 200 judgements.

**Why.** Each lets an answer move after the key is seen or overstates the sample.

**Result.** Phase 2 records the phase-1 sha256 and the agreement refuses a changed sheet; keys go to `phase2/<reader>/`; a reader declares one kind and a reviewer may not also read; the draw takes eight facts per rule and the report gives agreement per rule and the effective sample, the 24 rules.

**Consequence.** The datasheet states the effective sample.
