---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW62
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/tools/ingest.ts
supersedes: none
---

**What.** A scripted edit extracting `memory_ingest`'s argument checks into `stageInput` matched the first `pathsArg` line in the file, the scan tool's, and deleted the stage tool between them.

**Why.** The anchor was not unique to the tool being edited.

**Result.** Caught by the typecheck; the file was restored from git and the edit redone anchored inside the stage tool.

**Consequence.** None in the result.
