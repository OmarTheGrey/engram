---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: PC14
chapter: design
pillar: research
hypothesis: H4
evidence:
  - research/analysis/freeze.py
  - research/tests/test_freeze.py
  - research/analysis/instruction_arm.py
supersedes: none
---

**What.** E1's analysis code is held by the `prereg-interim` milestone, not a milestone of its own: its analysis module sits in `research/analysis/`, its two scripts join `THESIS_SCRIPTS`, its two configs `THESIS_CONFIGS`, its two make targets `THESIS_TARGETS`, and the freeze's inputs gain the two figures of the C4 walk E1 states and the listing entries F2 reads. Both scripts call `freeze_record`, write the manifest's combined sha256 into their output, and refuse a changed file without a deviation entry.

**Why.** The registration fixes each arm's code before its first interim or paid call. No milestone exists yet and the tag precedes every interim run, so the tag's hash records E1's code in time; one milestone keeps one check.

**Result.** `test_freeze.py` walks both scripts' real import graphs and finds nothing outside the manifest.

**Consequence.** After the tag, an edit to E1's code is a deviation entry.
