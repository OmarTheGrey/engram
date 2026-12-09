---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW62
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
supersedes: none
---

**What.** Whether an agent's person act names core's plan, none or a stale one is read from the operation's existing `pick`, not a new generated field.

**Why.** A new field changes every generator's draws, including the frozen one the TW61 counterexamples are pinned on.

**Result.** The pinned regressions replay as before; each property now meets the opened act and both refusals.

**Consequence.** The four renamed properties draw new seeds from their new names.
