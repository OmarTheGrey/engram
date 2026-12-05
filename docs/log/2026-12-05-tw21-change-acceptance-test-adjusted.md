---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW21
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/test/sessions.test.ts
supersedes: none
---

**What.** The review fix pass of card TW21 changed its own acceptance test, before the card merged: each stage names `--allow-outside`, and the planted key is held by the stage's screen before the gate, under the guarded policy and under twin.yaml, instead of being denied at the gate.

**Why.** The review asked for both behaviours (findings 4 and 8): the fixtures lie outside the harnesses' own folders, and a row holding a secret is now never written, so no denial event exists to assert.

**Result.** The test still shows own prompts staged with their source hash and locator, others not staged, the key held and never written or cached, an unknown format refused, scan writing nothing, and a staged prompt accepted, granted and read; 6 of 6 pass.

**Consequence.** None beyond the test.
