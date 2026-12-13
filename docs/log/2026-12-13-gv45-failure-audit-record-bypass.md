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

**What.** The audit's agreement step compared a reader's phase-1 sheets with the record of issue only while that reader's keys file existed, so a reader could read the keys, delete them, change phase 1 and pass.

**Why.** The check was keyed on the keys file rather than on the record.

**Result.** The agreement step now checks every reader the record of issue names, whether or not the keys file is still there, and still refuses keys with no record. A test deletes the keys after changing phase 1 and expects the refusal.

**Consequence.** The datasheet and the make target's line say so.
