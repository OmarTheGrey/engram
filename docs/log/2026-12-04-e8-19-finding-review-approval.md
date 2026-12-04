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
  - docs/decisions/XXXX-installing-engram-into-any-harness.md
supersedes: none
---

**What.** Claude Code's approval ignored a `disabledMcpjsonServers` in the project's `settings.json` or the user's, wrote a local settings file git could commit, and its wording claimed no person is asked.

**Why.** Review, M7. Claude Code keeps `.claude/settings.local.json` out of git only when it writes the file itself, and it still asks once to trust a folder.

**Result.** Every Claude Code settings file is checked for the disabled server; in a git work tree the project's `.gitignore` gains `.claude/settings.local.json` once, unless a line covers it; the report and ADR XXXX say the approval is by name and the folder's trust stays a person's.

**Consequence.** Superseding decision entry on the approval.
