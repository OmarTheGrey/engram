---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/hook.ts
  - packages/cli/test/hook-late.test.ts
supersedes: none
---

**What.** A call refused for want of time was never recorded when the hook had both `--server` and `--root`.

**Why.** The late record passed the hook's store roots on as workspace flags, which a named server refuses.

**Result.** The recorder of an ordinary block already left them out. Both now pass only the flags that say where the record goes.

**Consequence.** Such a refusal is now recorded at the server, which `packages/cli/test/hook-late.test.ts` holds for both harnesses.
