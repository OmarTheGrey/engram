---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW9
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/operator-key.test.ts
  - packages/mcp/test/mcp.test.ts
  - packages/mcp/test/supersede.test.ts
  - "pnpm exec vitest run --project @engram/server --project @engram/mcp --project @engram/view --project @engram/ui"
supersedes: none
---

**What.** In a run of four projects together, three files failed by the 30-second timeout, none of them the card's.

**Why.** Other cards' agents were running their test suites on the same machine.

**Result.** The Letta sealing case of `operator-key.test.ts`, the stdio explain case of `mcp.test.ts` and the `--supersede` listing case timed out at 30 s; run alone, the three files passed (46 tests, 2 skipped).

**Consequence.** Nothing changed in the code.
