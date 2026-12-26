---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV53
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/client.test.ts
  - packages/cli/test/commands.test.ts
  - packages/cli/src/registry.ts
supersedes: none
---

**What.** Three tests of the CLI project failed on the card's own commit. `durability` on GET /viewer broke the exact answer client.test.ts expects of `engram serve`, and rank-cut in `engram explain`'s help broke commands.test.ts's two help goldens.

**Why.** The second attempt committed before the CLI project had run; its tools.test.ts passed, and the commit message claimed gates that were still to come. The third attempt's first full run found them among 22 timeouts under load, told apart by their assertion errors.

**Result.** The viewer's expected answer names `durability: "full"`, and the golden holds the new help text. No code changed.

**Consequence.** Under load, every failure of a full run is read for an assertion before it is called load.
