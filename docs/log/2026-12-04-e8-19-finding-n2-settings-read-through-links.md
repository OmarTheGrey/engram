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
  - packages/cli/test/mcp-install-review2.test.ts
supersedes: none
---

**What.** A user `~/.claude/settings.json` that is a link (a dotfiles repository) or holds comments refused every Claude Code install.

**Why.** The three settings files read only to look for `disabledMcpjsonServers` were read with the write path's link and parse refusals (N1's cause, the second review of 2026-12-04, N2).

**Result.** They are now read following links, a missing one skipped and one that does not parse named in a note; the local settings file the installer writes keeps its link refusal (tested). Two tests fail on the earlier code.

**Consequence.** None beyond the tests.
