---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/cli/src/tools/workspace.ts
  - packages/cli/src/tools/context.ts
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** The review's minors: the rotation's resolved arguments (its new key's default path among them) are computed at plan time and held for its token, so the act writes the file its plan named though the clock moved; the erase plan names each scope's items as many as the acting actor may see (the scope diff from before the first event); `checkedPath` returns the canonical path it checked, which is the one opened; the subject export's default lies in the hook-guarded `exports/` folder.

**Why.** Each closes a gap between what a plan or a check said and what the act did.

**Result.** A test each; each fails under its mutant.

**Consequence.** A rotation planned and not confirmed holds its resolution until the session's 256 most recent are kept.
