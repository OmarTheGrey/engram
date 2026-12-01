---
date: 2026-12-01
author: claude-agent
type: decision
card: PC3
chapter: design
pillar: research
hypothesis: H1
evidence:
  - research/configs/pilot-design.json
  - research/configs/pilot-h1-smoke.json
  - research/configs/pilot-h1-b1.json
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** The lead answered on 2026-12-01: "Both on terra". The smoke run and the reference check B1 are judged by `openai/gpt-6.1-terra` (no temperature, reasoning none, the roster's pinned routing), through pilot copies the design script writes: `pilot-h1-smoke-gatemem.json`, `pilot-h1-smoke-mem-inv.json` (suite `pilot-h1-smoke.json`) and `pilot-h1-b1.json`, each with its registered config's items, seeds, conditions, store and model, capped at H1's cap.

**Why.** The registered `smoke-h1*.json` and `b1-gatemem-reference.json` stay as the confirmatory design's; the copies carry the pilots' judge and cap, so no operator variable is needed for them.

**Result.** Priced with terra: the smoke run 1.06 and B1 5.17 high, against 7.28 with GPT-4o. H1's minimum falls to 15.15 and H2 gains 4 questions.

**Consequence.** Card PC5 runs the copies.
