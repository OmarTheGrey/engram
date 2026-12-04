---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.20
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/hook.ts
  - packages/cli/src/tools/context.ts
supersedes: none
---

**What.** The PreToolUse hook protects the log, its SQLite companions and the folders holding them, not each file in the log's folder: a `cat` of `secrets/<id>.key` beside the log is not blocked.

**Why.** The brief puts created keys under the workspace's `.engram` folder, which the hook protects only against removal of the folder.

**Result.** A backlog row adds the secrets folder and the key folder to the hook's protected files.

**Consequence.** Until then the key files' owner-only mode is their protection on POSIX.
