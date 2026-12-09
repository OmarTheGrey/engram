---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/twin/voice.test.ts
supersedes: none
---

**What.** A debugging shell command hung for three minutes and was moved to the background.

**Why.** A stray `cat > file` with no input read standard input, which never closed.

**Result.** Stopped; the debug test written with the editor instead and removed after.

**Consequence.** None.
