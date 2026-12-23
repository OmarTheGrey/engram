---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: PC15
chapter: design
pillar: research
hypothesis: H1
evidence:
  - packages/runner/src/guard-models.ts
  - packages/runner/src/judge.ts
  - research/configs/e3-guard-llama-guard-4.json
supersedes: none
---

**What.** The review of 2026-12-23 found that the Llama Guard arm reaches its model through `liveJudgeCall`, chat completions with a system prompt. Hosted Llama Guard 4 endpoints apply the model's own chat template on the server: it writes its own task header with the default categories S1 to S14, wraps each user turn, and (as in the Llama Guard 3 and 4 templates) requires turns alternating user and assistant, rejecting a leading system turn.

**Why.** Either the call errors and failing closed withholds every item, a strawman, or the custom category inside the user turn is never applied as one; the registered "custom category" design is then not met. Not checkable offline: plausible, not confirmed.

**Result.** The arm loses its system prompt, and its live run is refused until a recorded template check on the pinned endpoint shows the custom category applied.

**Consequence.** A Backlog step for the pinning work.
