---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: PC10
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
  - research/configs/openrouter-endpoints.json
  - research/configs/openrouter-endpoints/2026-12-07/deepseek_deepseek-v4-flash-0731.json
supersedes: none
---

**What.** M1 is `openrouter/deepseek/deepseek-v4-flash-0731`, DeepSeek V4 Flash in its dated 0731 revision, in place of V4 Pro; GLM-5.3 is its registered fallback. The lead's decision of 2026-12-07, recorded by the orchestrating session: "Let's add flash as a main option with glm as a fallback".

**Why.** V4 Pro's input price at `wafer/us` rose about nine times by 2026-12-05 (`docs/log/2026-12-05-twin-plan-finding-m1-input-price.md`), which put the pilots above their budget.

**Result.** The slot keeps its name. The pre-registration's Models section, ADR 0054's amendment and every config naming M1 say Flash; V4 Pro's listing, pin, ratios and the confirmatory cost table stay as its record. A fallback is a whole-model switch decided before a pilot starts, in its own pull request with a fresh listing and the estimates rerun, never per call.

**Consequence.** Every pilot runs on Flash unless a switch is merged first.
