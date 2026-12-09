---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/tui/screens.test.ts
  - scripts/test/vitest-exit-code.test.ts
supersedes: none
---

**What.** In the review, `packages/cli/test/tui/screens.test.ts` and `scripts/test/vitest-exit-code.test.ts` failed while several agents ran gates on the machine.

**Why.** Both spawn processes or render frames against timeouts that a loaded machine overruns; neither touches this card's code.

**Result.** Each passed when run alone. In this fix pass's own whole run of the cli project the same two and also `packages/cli/test/operator-key.test.ts` (a 30-second timeout) and `packages/cli/test/tui/twin.test.ts` failed under the same load; each passed alone.

**Consequence.** Read a failure of either under load by rerunning the file alone before treating it as this card's.
