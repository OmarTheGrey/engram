---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: PC14
chapter: design
pillar: research
hypothesis: H4
evidence:
  - research/configs/f2-figure.json
  - research/configs/openrouter-endpoints/2026-12-13/models.json
  - research/scripts/f2_figure.py
supersedes: none
---

**What.** F2's parameter counts are read from the saved listing of 2026-12-13, each with the listing's own words as evidence, and the script refuses a count the words do not hold: Qwen4-35B-A3B 35 and 3, Gemma 4 31B 30.7 dense, LFM2.5-24B-A2B 24 and 2.45, Nemotron 3.5 Lightning 30 and 3, Nemotron 3.5 Super VL 120 and 12, Muse Glimmer 30B 30 dense. Qwen3.5 9B's listing gives one count and names no experts, so its active count is taken as its total and the legend says so.

**Why.** AGENTS.md rule 9 forbids hand-typed numbers; no committed record held the sizes, and the roster's notes give only three. The listing is the source the roster was pinned from.

**Result.** A test changes one count's evidence and sees the refusal.

**Consequence.** Qwen3.5 9B's active count is an assumption, named wherever F2 is shown.
