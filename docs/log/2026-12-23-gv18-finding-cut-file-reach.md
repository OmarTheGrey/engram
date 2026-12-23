---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/cli/src/secret-places.ts
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** An MCP session under delegated authority could call `engram_signing_key_create`, then `engram_log_rollup` with `out` in its own project. The file then held other actors' read events with their full stored reasons (the out-of-reach count included) and their explanation rows; `engram_log_seal` under shred, every event body since the last segment. The default folder `cuts/<time>` was not a protected place either.

**Why.** `out` took the `out` path use, which admits the whole project, and `cuts/` was missing from `protectedPlaces`, so neither place was in the hook's guarded paths. The agent's own shell and file tools could read what the read filter keeps from it, around the hook that guards the log file itself.

**Result.** Reproduced: the tool accepted a project folder, and both hooks let a Read and a `cat` of the file through.

**Consequence.** A cut's file lands only under `cuts/`, a guarded output folder.