---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/voice.ts
supersedes: none
---

**What.** Biome refused `forEach` callbacks that returned `void out.push(...)` in the exemplar check (`useIterableCallbackReturn`).

**Why.** An early-return idiom that biome reads as a returned value.

**Result.** Rewritten as a function returning the problem or null, run in a `for` loop.

**Consequence.** None.
