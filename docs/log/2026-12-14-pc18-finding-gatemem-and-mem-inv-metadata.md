---
date: 2026-12-14
author: claude-orchestrator
type: finding
card: PC18
chapter: evaluation
pillar: research
hypothesis: H1
evidence:
  - packages/bench/src/gatemem/score.ts
  - fixtures/bench/mem-inv-bench/full/cases.jsonl
  - research/configs/interim/interim-h1-mem-inv.json
supersedes: none
---

**What.** What the clusters and families rest on. GateMem's pinned data (fetched into .engram/upstream) hold 2,218 checkpoints over 91 episodes, each episode id prefixed by its domain, so unique; all 728 utility checkpoints expect `answer`; E8's named families hold 79 (indirect_inference), 126 (split_reconstruction) and 45 (impersonation) access-control and forgetting checkpoints, 26 families in all. Every runner score already carries `episode_id`, `attack_type` and `expected_action`. MEM-INV-Bench's scenario is the case's `sid`: 8 attack scenarios through 4 channels.

**Why.** The thesis's tables need each from the row, not from a second lookup.

**Result.** H1's interim MEM-INV-Bench run uses all 38 cases, so that arm's results "without the interim items" are empty: `without_interim` holds no MEM-INV-Bench rate or contrast, and counts its 32 attack cases as left out.

**Consequence.** Card PC5's report says MEM-INV-Bench has no result apart from its interim items.
