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
  - docs/decisions/XXXX-installing-engram-into-any-harness.md
supersedes: docs/log/2026-12-04-e8-19-decision-claude-code-approval.md
---

**What.** Claude Code's project server is approved by name in `.claude/settings.local.json` unless any of its settings files disables it, with a `.gitignore` line in a git work tree; the folder's trust stays a person's act.

**Why.** The first entry said no person is asked, which holds only in a folder already trusted (review, M7).

**Result.** ADR XXXX decision 8 rewritten; the report says both points.

**Consequence.** None.
