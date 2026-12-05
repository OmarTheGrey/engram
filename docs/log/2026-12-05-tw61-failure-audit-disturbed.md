---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW61
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - research/scripts/gate_mutation_audit.py
supersedes: none
---

**What.** Two runs of the gate mutation audit by its script failed during the fix pass without judging a mutant: once on a modified tracked test file, once because the working tree's status changed during the run (mutant `I9-link-ignores-previous`).

**Why.** The audit copies the tracked files and refuses a checkout that is dirty or changes while it runs; the first run started before a test edit was committed, and during the second a log entry was written into `docs/log/`.

**Result.** Run again on the committed branch with nothing written meanwhile: sha256 `842da604...`, unchanged.

**Consequence.** The audit runs alone, on a committed tree, with no file written until it ends.
