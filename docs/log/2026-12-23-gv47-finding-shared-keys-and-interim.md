---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV47
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/judge-check.ts
  - research/configs/interim/manifest.json
  - docs/tasks/PC19.md
supersedes: none
---

**What.** Two things the build showed. First, two replies of one checkpoint and condition at different seeds with the same text share the second judge's cache key (ADR 0017's key holds the judge's seed, not the reply's), so the fixture records 33 calls for 40 replies; a seeded judge given the same prompt answers alike, and H1's pilot runs one seed. Second, card PC12's interim manifest has no copy of E7 (Nemotron 3.5 Lightning on the first 100 interim replies); the runner reads any judge-check config, so the copy is a config row.

**Why.** The key is the deciding judge's own; the manifest predates the harness.

**Result.** Nothing changed for the first; the second is card PC19's ("every arm a free model can run has its interim copy").

**Consequence.** Card PC19 adds the interim judge-check copy.
