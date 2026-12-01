---
date: 2026-12-01
author: claude-agent
type: failure
card: X22
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/openrouter-endpoints.json
  - packages/runner/scripts/run.ts
supersedes: none
---

**What.** The first design failed review on two blockers: the ratios were the model-list price over the catalogue, not the pinned endpoint's, and cache reads were billed at the higher of the input and output ratios; and the sum read only the checkout's own `.engram/runs`.

**Why.** The card spoke of a list-to-catalogue ratio and of `.engram/runs`; I did not check the registered pins in `research/configs/openrouter-endpoints.json`, nor that every card runs in its own worktree. My mutations missed it, since M1's two ratios were equal.

**Result.** Both fixed in the fix pass, with tests on wafer/us's prices and on two roots.

**Consequence.** A money check is tested on a model whose ratios differ in every part.
