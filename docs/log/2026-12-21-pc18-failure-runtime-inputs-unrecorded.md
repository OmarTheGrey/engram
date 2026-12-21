---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - research/tests/test_freeze.py
supersedes: none
---

**What.** What the converter's command reads outside the manifest went unrecorded: the pilot run configs the Makefile passes, each benchmark fixture's `manifest.json`, and the Makefile recipe itself.

**Why.** The manifest holds what can alter a table by design; these change for other reasons (a pilot config's spend fields), so freezing them would refuse honest runs, and nothing recorded them instead.

**Result.** Every result's freeze record now holds `runtime_inputs`: each thesis target's recipe as `Makefile#<target>`, the runner configs it names, and `fixtures/bench/*/manifest.json`, each with its sha256, beside the manifest and never in it. One test, failing on the old code.

**Consequence.** A reader sees exactly what the converter read.
