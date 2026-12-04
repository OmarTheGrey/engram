---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/context.ts
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** A tool's path is resolved against the project and admitted only inside the project, the workspace's `.engram` folder (the SQLite log's folder), `<home>/.engram`, the key folder `<home>/.engram-keys`, or a folder `--allow-path` names; judged by real path, so a link inside the project that leads out is refused.

**Why.** Brief decision 4. The key folder is needed because ADR 0051 refuses an operator key in the log's folder or in a repository, and a project usually is one.

**Result.** Tests refuse a path elsewhere and a junction out of the project, and admit an `--allow-path` folder; a mutant that compares unresolved paths is killed.

**Consequence.** `--allow-path` is a launch flag Phase B adds to `engram mcp`.
