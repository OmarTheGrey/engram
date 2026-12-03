---
date: 2026-12-03
author: claude-agent
type: failure
card: E8.7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/findings.ts
supersedes: none
---

**What.** The first mutation sweep's script crashed decoding vitest's output on Windows and left one mutant in the source, which the next check found and put back by hand.

**Why.** Python read the child's output as cp1252, and the script restored the file only after the loop.

**Result.** The script now reads bytes, decodes UTF-8 and restores in a `finally`; the restored line was checked by grep before any commit.

**Consequence.** Nothing committed carried the mutant.
