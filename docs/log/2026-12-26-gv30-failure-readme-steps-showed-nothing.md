---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV30
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - README.md
  - packages/cli/README.md
  - packages/mcp/README.md
supersedes: none
---

**What.** The review's B4. The README's `engram tui` and `engram serve` lines opened the example as Alice without her team, so a newcomer who had just written a memory saw none.

**Why.** The guard's commands were run before they were printed; these two were not. Every command states its memberships, and a missing one looks like an empty workspace.

**Result.** Both now name `team:payments`. Other places where a newcomer stops were mended too: the folder to work in, what `--retrieval index` does, Git Bash on Windows, the flags of `engram mcp install`, and that a folder's own files are unknown until a read takes them in. All steps were then walked as printed (docs/log/2026-12-26-gv30-milestone-readme-walked.md).

**Consequence.** A README command is printed only after it was run as printed.
