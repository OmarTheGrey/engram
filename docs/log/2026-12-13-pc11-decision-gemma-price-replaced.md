---
date: 2026-12-13
author: claude-agent
type: decision
card: PC11
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/model/custom.ts
  - packages/runner/src/model/custom-models.json
  - research/configs/spend-ratios.json
supersedes: none
---

**What.** A custom model entry may now replace a catalogue model's price alone (`replacesCataloguePrice`), and Gemma 4 31B's does.

**Why.** pi-ai 1.3.0 prices Gemma 4 31B with no cache read, so its ledger meters none of the cache reads `makora/fp8` bills at 0.075 a million, and spend-ratios.json's rule gives such an endpoint no ratio, which would refuse M1's fallback and an H4 member under the cap.

**Result.** The runner and the roster read Gemma's price from the entry, the catalogue's model otherwise kept; its ratio is 1. Tested in `pc11-pilots.test.ts` and `test_pilot_roster.py`.

**Consequence.** Pilot-run code edited: `packages/runner/src/model/custom.ts`.
