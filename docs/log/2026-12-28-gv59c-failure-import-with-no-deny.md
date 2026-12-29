---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/start.ts
  - packages/cli/bin/engram.mjs
  - packages/cli/test/hook-damage.test.ts
supersedes: none
---

**What.** A check that could not be loaded ended the hook with an error in place of a refusal.

**Why.** The short path was imported where nothing caught its failure. A harness that does not block on a failed hook lets the call through.

**Result.** Such a check now goes to the watched hook, as before the card. A built form that does not start is followed by the source, and the launcher refuses the call itself when that ends without an answer too.

**Consequence.** Each file of the hook's graph is made unloadable in turn, in both forms, and each time the call is refused.
