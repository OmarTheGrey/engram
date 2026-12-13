---
date: 2026-12-13
author: claude-orchestrator
type: change
card: PC12
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - docs/tasks/PC12.md
supersedes: none
---

**What.** Two sentences corrected after the second review of card PC12, which found the fix pass sound and nothing else to block the merge.

**Why.** The pre-registration's status paragraph still said the first live run is on Qwen4-35B-A3B, against its own amendment: the first live call is now an interim run on a free endpoint. The request budget is counted per machine, and the card did not say what that assumes.

**Result.** The status paragraph gains a dated amendment: "live" is read as "paid" in that sentence, and the first live call follows the `prereg-interim` tag on Gemma 4 31B. The card states the budget's assumption: one machine uses the key for interim runs, and nothing retries below the meter. `make lint-docs` passes.

**Consequence.** If a second machine ever runs interim runs on the same key, the account's own limit is the only bound, and the card says so.
