---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC12
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/interim.ts
  - research/configs/pilot-h1-b1.json
supersedes: none
---
**What.** The class rule refused a free model only for an experiment config; the smoke run's and B1's pilot copies are pipeline configs, and the rule let them through with a free judge, though other guards caught it.

**Why.** The card's rule (every config that is not interim) was coded as the registered experiments' rule.

**Result.** The rule reads no kind, covers every role the config names, and runs at count time too, before any data is read; tests cover the three pilot copies, a registered config and COUNT=1.

**Consequence.** None for any committed config.
