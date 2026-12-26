---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/snippets.ts
  - packages/cli/test/mcp-install.test.ts
  - packages/cli/test/tui/flows-surfaces.test.ts
supersedes: none
---

**What.** The second review: `engram mcp install --audience-keys keys.json` wrote the path as given, while `--db` was made absolute. A harness that launches the entry from another folder got exit 2 and no Engram server at all, or, where that folder holds a keys.json, an audience resolved from the wrong file.

**Why.** The flag was carried into the entry but not added to the list of flags that hold paths, which nothing compared with the registry.

**Result.** Tests failed first: the printed and the written entry, the terminal interface's snippet, and every flag of `engram mcp` and `engram hook` the registry says names a file. The last also found `--jwks`, fixed with it, a URL kept as given. An entry installed in one temporary folder and launched from another resolves its audience over MCP.

**Consequence.** A new file flag that is not written absolute fails the registry test.
