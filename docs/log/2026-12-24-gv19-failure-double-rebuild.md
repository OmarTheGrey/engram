---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/log.ts
  - packages/server/src/workspace.ts
  - packages/cli/test/log-rebuild.test.ts
supersedes: none
---

**What.** `engram log rebuild` opened the log through the shared opener, whose `openProjection` could already rebuild a lost projection from a snapshot without walking the chain; the command then rebuilt again. The generation moved twice and the promise that the chain was walked whole covered only the second pass.

**Why.** The opener's rebuild at open was added for every surface, the command included.

**Result.** `openWorkspace` takes `projectionAtOpen: false`, which only this command gives. A CLI test with the projection's head deleted saw generation 2 before and sees 1 now, loaded from the snapshot with the chain walked.

**Consequence.** `engram_log_rebuild`, which runs the command, makes one rebuild too.
