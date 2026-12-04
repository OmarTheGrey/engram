---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.20
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/context.ts
  - packages/cli/src/tools/workspace.ts
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** Review finding E8.20-2 (critical): `engram_log_checkpoint`'s `out` and `memory_erase`'s `receipt` wrote over existing files (the operator key, keys.json, .claude/settings.json, README.md; probes p4 and p8), with no plan saying so.

**Why.** The CLI writes those files with an overwrite, and the tools passed any admitted path through.

**Result.** Every output is a new path: checked absent, then created exclusively (`wx`) before the command or the tool writes into it, released when the act fails; a protected place is never an output. The erase plan names the receipt file it will create. A test per target and tool leaves each file's bytes unchanged; a mutant that allows replacing fails.

**Consequence.** A name already taken is refused with the path; the agent chooses another.
