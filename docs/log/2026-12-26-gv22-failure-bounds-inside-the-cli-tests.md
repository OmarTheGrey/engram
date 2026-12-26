---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/flows-surfaces.test.ts
  - packages/cli/test/tui/parity-surfaces.test.ts
  - packages/cli/src/tui/app.ts
  - packages/cli/src/tui/snippets.ts
supersedes: none
---

**What.** A whole cli run on the rebased tree failed two tests on neither an ordinary assertion nor a test's own limit.

**Why.** Both met a wall-clock bound in the code they drive: `settled()` gives up after 25 seconds, `tryHook` kills its child after 45.

**Result.** `flows-surfaces` said the interface did not settle. `parity-surfaces` got a null exit code from the hook; that the 45-second timer killed it is inferred, since nothing records the kill. Each file passes alone, the first test in 1.6 seconds, the second in 56.4 of its 60. This card changes neither the tests nor those two sources. The hook took 9.1 and 18.1 seconds to start on this tree, 9.0 and 10.1 on card GV53's, at about 93 percent processor load.

**Consequence.** Card GV59: the bounds, and the hook's start time, which a user waits for too.
