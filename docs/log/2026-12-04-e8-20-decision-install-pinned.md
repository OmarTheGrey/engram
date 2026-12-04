---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/install.ts
  - docs/decisions/XXXX-cli-operations-through-mcp.md
supersedes: none
---

**What.** `engram_install` is pinned to the session's own launch: its actor's id, level and memberships, its authority (model kept as `--authority model`), its toolsets and `--allow-path` folders, and its workspace flags or server; its schema admits only the harness, user, print, no_skill, no_rules and hook. A write is an operator's act with a confirm token whose plan lists every file; print takes none.

**Why.** E8.19's finding: an install that an argument could point at another actor would let a steered agent hand its harness to someone else. Rewriting a harness's config cannot be taken back by the agent alone.

**Result.** Tests for each; an unknown argument is the dispatch's invalid arguments, so nothing is written.

**Consequence.** Installing as another actor stays a person's act at the terminal.
