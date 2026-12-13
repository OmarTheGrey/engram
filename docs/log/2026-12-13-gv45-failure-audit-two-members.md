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
  - research/configs/team-memory-audit.json
supersedes: none
---

**What.** The audit config named two blind members, so Fleiss' kappa could not be computed, and the hash check was skipped when a reader's record of issue was missing.

**Why.** The record sat in the reader's own folder and its absence was read as no phase 2.

**Result.** The config names three readers, as the label audit does, each sheet's kind declared when written; the record of issue sits in the kit's root, and an agreement run refuses keys with no record or with phase-1 sheets changed after it. The datasheet states that a reader with write access could still alter both.

**Consequence.** Fleiss' kappa is reported over three members.
