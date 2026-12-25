---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/commands.test.ts
  - packages/cli/test/tui/frames-surfaces.test.ts
  - packages/cli/test/supersede.test.ts
supersedes: none
---

**What.** The first whole CLI run failed 19 tests, none of them load. Eighteen were this card's: the help text gained `--audience` and `--audience-keys` without its golden, and `engram serve` and `engram mcp` each gained one flag, so sixteen terminal frames counted one too few. One was not: supersede.test.ts's API key expired at 12:00 UTC that day, and the MCP HTTP transport judges a key at the wall clock.

**Why.** The implementation was committed after its own tests and the lint, before a whole CLI run.

**Result.** The golden help text and the sixteen frames follow the registry (one number moved in each frame); the key expires in 2099, the line cards GV22, GV35 and GV53 wrote on their branches. The five files pass (272 tests).

**Consequence.** Card GV21's branch gives the transport the injected clock, the cause's own fix.
