---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW-ROUND2
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - make lint-docs
  - "uv run pytest research/tests/test_prereg.py -q"
  - docs/research/preregistration.md
supersedes: none
---

**What.** Cards TW35 (#289), TW37 (#287) and TW59 (#288) were checked by the orchestrating session itself, not by an independent review agent, and merged by squash.

**Why.** They change documents only: TW37 and TW59 add evaluation proposals U8 to U16 marked not scheduled, and TW35 adds one finding (the Letta agent file format is deprecated) and no code. An independent review is spent where code can be wrong.

**Result.** `make lint-docs` exited 0 and `research/tests/test_prereg.py` passed 10 of 10 on each.

**Consequence.** Registering, pinning or funding any proposal stays the lead's decision.
