---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp-install.ts
  - packages/cli/test/mcp-install-review.test.ts
  - docs/tasks/E8.19.md
supersedes: none
---

**What.** Windsurf is now Devin Desktop: harness `devin` (alias `windsurf`) writes `.devin/mcp_config.json` (`mcpServers`), `~/.config/devin/mcp_config.json` (`%APPDATA%\devin` on Windows) with `--user`, the skill in `.agents/skills/`, and the rule `.devin/rules/engram.md` with `trigger: always_on`.

**Why.** Phase A printed Windsurf's entry, its place unclear; docs.devin.ai/cli/extensibility/mcp/configuration and docs.devin.ai/desktop/cascade/{mcp,skills,memories} now give the files and the shape.

**Result.** Project and user installs tested; a second run writes nothing.

**Consequence.** The card's table and ADR 0061 name devin.
