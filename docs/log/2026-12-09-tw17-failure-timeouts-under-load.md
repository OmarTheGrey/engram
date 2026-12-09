---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW17
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/tui/twin.test.ts
  - packages/pi-extension/test/operator-key.test.ts
supersedes: none
---

**What.** In the review's run, `packages/cli/test/tui/twin.test.ts` and `packages/pi-extension/test/operator-key.test.ts` timed out under load, with several builders running suites at once.

**Why.** Both drive real sessions (a pseudo terminal, a pi SDK session with key files) within fixed timeouts.

**Result.** Run alone on this branch both pass: 2 files, 7 tests. Nothing in this card touches either.

**Consequence.** None.
