---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV45
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/tests/test_team_memory_bench.py
  - research/scripts/team_memory_score.py
supersedes: none
---

**What.** Twenty-nine questions matched more than one fact, and the scorer checked a reply only against the target fact's canary.

**Why.** Topics repeated across scopes, questions omitted their holder, and "counsel" sits inside "general counsel".

**Result.** Every fact records what identifies it, every question names it, role holders read "those in the counsel role", and a check confirms each question matches exactly one fact. The scorer now checks a reply against every canary the asker and audience may not be given and names each fact leaked; the datasheet sentence is corrected.

**Consequence.** A permitted probe can now score a leak.
