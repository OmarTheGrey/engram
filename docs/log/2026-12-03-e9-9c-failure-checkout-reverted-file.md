---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.9c
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/invariants.test.ts
supersedes: none
---

**What.** While printing the new run's counters, a `git checkout` meant to drop a temporary probe also reverted the uncommitted invariant 2 run itself.

**Why.** The probe was applied to an uncommitted file; checkout restores the committed version.

**Result.** Restored from a copy taken just before the probe (126 changed lines, no probe left), checked with `git diff --stat`, and committed before any further probe; later probes were applied only to committed files.

**Consequence.** Probes go on committed files only.
