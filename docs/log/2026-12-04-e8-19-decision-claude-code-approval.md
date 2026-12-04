---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.19
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp-install.ts
  - packages/cli/test/mcp-install.test.ts
supersedes: none
---

**What.** For Claude Code the installer adds `engram` to `enabledMcpjsonServers` in `.claude/settings.local.json`, unless the person listed it in `disabledMcpjsonServers`; it never marks a Codex project or a Gemini folder trusted.

**Why.** Claude Code asks a person to approve a project server once; the setting approves exactly this server. Trust in Codex or Gemini covers the whole project, a wider grant than the request.

**Result.** The setting is documented for any settings file (code.claude.com/docs/en/settings-reference, read 2026-12-04); the local file is the person's own and kept out of git by Claude Code. A disabled server is left as it is and the report says so.

**Consequence.** The report names the trust step for Codex.
