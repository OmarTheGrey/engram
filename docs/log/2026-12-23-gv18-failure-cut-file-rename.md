---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/log.ts
  - packages/cli/test/log-cut.test.ts
supersedes: none
---

**What.** A cut's file was renamed into place after the commit, after a check that the name was free. On Windows a rename replaces its target, so a file another process put there between the check and the rename was overwritten; the new test failed, the commit throwing nothing. A crash between the commit and the rename left the file only as a hidden `.partial`, and nothing told the operator.

**Why.** The first fix pass covered a rename that throws, not one that silently replaces, nor a process that dies.

**Result.** Fixed: the file reaches its name by a hard link, which fails on a taken name in one step (a rename after a check only where links are unsupported). The next cut names each leftover temporary file, with the verify command that says whether to rename or delete it.

**Consequence.** File placement on Windows is tested, not assumed.
