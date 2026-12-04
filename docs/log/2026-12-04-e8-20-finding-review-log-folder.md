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
  - packages/cli/src/secret-places.ts
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** Review finding E8.20-3: with the log at `<home>/engram.db`, the log's folder (the home) was an admitted tool folder, so `~/.ssh/id_ed25519` could be imported (probe p6).

**Why.** The workspace's folder was taken as the log's folder, whatever it was.

**Result.** Only tool-owned folders are admitted: the project, the workspace's `.engram` folder (the log's folder only when it is named `.engram`), `<home>/.engram`, `<home>/.engram-keys`, and `--allow-path` folders; the launch's log stays openable by a log argument. A test with the log at `<home>/engram.db` refuses the SSH key; a mutant restoring the log's folder fails.

**Consequence.** A log kept elsewhere has its secrets and outputs under `<home>/.engram`.
