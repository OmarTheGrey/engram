---
date: 2026-12-13
author: claude-agent
type: change
card: PC11
chapter: design
pillar: research
hypothesis: H5
evidence:
  - docs/tasks/PC9.md
supersedes: none
---

**What.** Card PC9 now says that the tau2 harness must check the simulator's sent parameters against the judge's pinned endpoint, `cohere/fp8`, before H5's first live call.

**Why.** The review: with the `user_simulator` role removed when the simulator moved to the judge slot, no recorded role checks what tau2 sends the simulator, and `require_parameters` would refuse a call the endpoint cannot honour only at run time.

**Result.** One sentence in `docs/tasks/PC9.md`'s card PC11 note; nothing else changes.

**Consequence.** The harness card owns the check.
