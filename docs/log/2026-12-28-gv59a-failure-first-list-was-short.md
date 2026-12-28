---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV59
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/scan.ts
  - packages/perf/test/run.test.ts
supersedes: none
---

**What.** The first list missed 36 buttons of the terminal interface, and 39 of its first 492 examples were not answered.

**Why.** The scan knew one of the two ways a screen names a button. The examples were written from the schemas and the help.

**Result.** The missed ones were found by reading the screens again, not by a test, since a scan cannot miss what it does not know. Of the examples, most named a policy, a voice or a held answer the world did not have yet; one met a real defect in the offboarding. Adding the package also moved an unrelated dependency, jose, in the lockfile; that was put back, so only the new package is in it.

**Consequence.** Part f's audit should look for what a scan does not see, surface by surface, and not trust the count.
