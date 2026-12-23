---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC14
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - research/analysis/instruction_arm.py
  - research/tests/test_instruction_arm.py
  - docs/research/preregistration.md
supersedes: none
---

**What.** The independent review found that T3 left out a registered field of E1. The pre-registration's E1 Baselines reads "C5, enforcement, on the same model and items; C2 and C3 on M1 from H1, descriptive." The table gave neither M1's C2 rate nor its C3 rate, only the paired C3 minus C4 mean. Its model filter also kept preset medium alone, so M1's C2 rows (preset none) could never reach it.

**Why.** The builder read the Table field (C3 minus C4 beside T3) and missed the Baselines field.

**Result.** A planted-session test, `test_m1s_registered_baselines_c2_and_c3_are_given_descriptively`, failed first. It passes now, with its without-interim companion.

**Consequence.** The field lands before the `prereg-interim` tag, so no deviation entry is needed.
