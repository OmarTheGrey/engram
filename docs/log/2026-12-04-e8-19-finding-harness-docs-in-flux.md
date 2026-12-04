---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.19
chapter: related-work
pillar: plane
hypothesis: none
evidence:
  - docs/tasks/E8.19.md
supersedes: none
---

**What.** Three harnesses changed their documentation recently: Cursor's pages redirect to Grok Build's (paths keep `.cursor`), VS Code marks its editor-managed MCP harness (`.vscode/mcp.json`) deprecated with removal in February 2027, and opencode documents a V2 config (`mcp.servers`).

**Why.** The installer writes where each harness reads today; a stale layout would write a file no harness reads.

**Result.** The table in the card names each URL and the access date 2026-12-04. The installer writes the shapes every current version still reads (V1 for opencode unless the file is V2; `.vscode/mcp.json` with a note pointing at `--user` for the Copilot harness).

**Consequence.** Recheck the table when a harness ships a release that moves a file; `layoutOf` is the one place to change.
