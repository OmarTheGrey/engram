---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.19
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/tasks/E8.19.md
  - docs/decisions/0061-installing-engram-into-any-harness.md
supersedes: docs/log/2026-12-04-e8-19-decision-harness-files.md
---

**What.** The harness files as revised on 2026-12-04: VS Code's native `.mcp.json`, shared with Claude Code; Devin Desktop (alias windsurf) written, not printed; opencode's and generic's block in CLAUDE.md where no AGENTS.md is; Codex's AGENTS.override.md; COPILOT_HOME for skills.

**Why.** The review checked each harness's documentation again (code.visualstudio.com, docs.devin.ai, opencode.ai/docs/rules).

**Result.** The card's table and ADR 0061 decisions 1, 2, 5 and 6 carry the revision; print only remains for Claude Code's user scope, Claude Desktop without `--user` and its Store install, and generic.

**Consequence.** None.
