---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: PC14
chapter: design
pillar: research
hypothesis: H4
evidence:
  - research/scripts/f2_figure.py
  - research/configs/f2-figure.json
  - research/tests/test_instruction_arm.py
supersedes: none
---

**What.** The final review's third round made 21 probes against the committed f2-figure.json. All 10 single-field and swap typos were refused. Accepted: two coordinated evidence and basis rewrites on Lightning (total 3, active 3, '3B active parameters', 'dense, as stated'; total 30, active 30, '30B total', 'taken as dense: x'), an empty reason after 'taken as dense: ' (qwen3-5-9b), and total_b as the string '35', which float() coerces.

**Why.** The author picks the evidence substring and active_basis; nothing checks either. So f2_figure.py's docstring (lines 13 to 21) and the F2 sizes decision claim more than the code checks.

**Result.** Not blocking: each needs a false basis across three fields, or is harmless. One test's match was shortened to 'more active', the message unchanged.

**Consequence.** A later card: say the roles hold given the evidence and basis as written, or require the longest stating phrase; require a dense reason; type-check counts.
