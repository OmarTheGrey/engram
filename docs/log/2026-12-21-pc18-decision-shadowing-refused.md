---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: PC18
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - research/tests/test_freeze.py
supersedes: none
---

**What.** The freeze refuses, by name (`ShadowedModule`), any file or package in a thesis script's folder named after a top-level module the covered code imports that Python would otherwise find (built in, under `research/`, or on the path); a module found only there, a bare sibling import, is walked into the manifest instead.

**Why.** The orchestrating session's decision on the re-review: shadowing a library is never intended, and walking it alone would freeze an accident.

**Result.** Rerun on a temporary clone under the real command, a plain shadow is refused. A shadow that also replaces `freeze_record` defeats any check made inside the process it controls; `make analysis-hash` and the tests in the same clone refuse it by name.

**Consequence.** A shadow cannot pass unseen through an honest check; code that rewrites the checker is beyond any in-process freeze.
