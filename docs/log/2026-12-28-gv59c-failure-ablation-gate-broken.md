---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/bench/test/ablation-unreachable.test.ts
supersedes: none
---

**What.** The card broke the gate that keeps ablations out of what ships, and the first report did not say so.

**Why.** Only the suites of the packages touched had been run. That gate is in packages/bench and reads every package.

**Result.** It now names core's four entries and the launcher's one computed import, looks for the projection override in what each entry gives out, and walks what the built CLI is made from, which it makes afresh.

**Consequence.** A card that adds an entry or a launcher runs packages/bench too.
