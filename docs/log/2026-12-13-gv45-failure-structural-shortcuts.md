---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV45
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/scripts/team_memory_bench.py
  - research/results/h1-team-memory-bench.json
supersedes: none
---

**What.** The structure predicted the outcome: the asker's relation to the subject reached 0.81 accuracy, every paraphrase question was withheld, every above-clearance probe was on a sensitive kind.

**Why.** Probes of each kind were drawn for one outcome only.

**Result.** Each non-public fact is probed in pairs, one permitted and one withheld of one relation, form and attachment; every template serves both. A gate fits classifiers on the development split and scores the test split by balanced accuracy, at most 0.60: template 0.508, kind 0.500, relation 0.500, their combination 0.504, question words 0.548 (`research/results/h1-team-memory-bench.json`).

**Consequence.** The gate is a test and a check.
