---
date: 2026-12-04
author: claude-agent
type: change
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp-install.ts
  - packages/cli/test/mcp-install.test.ts
  - test/e2e/mcp-install.e2e.test.ts
  - packages/mcp/skill/engram/SKILL.md
  - docs/decisions/XXXX-installing-engram-into-any-harness.md
supersedes: none
---

**What.** `engram mcp install <harness>` merges the MCP entry, the Engram skill and an always-loaded rules pointer into the files nine harnesses read, idempotently, with a backup, and a refusal that writes nothing.

**Why.** The lead asked on 2026-12-04 that any harness reach Engram through the MCP with no human input; only Claude Code and Codex had configs, written by hand.

**Result.** 76 installer tests pass on temporary homes and projects (`pnpm exec vitest run --project @engram/cli`: 1,370 passed); the e2e case installs into a fresh project and the handshake runs through exactly the command written into `.mcp.json`. Mutants: the TOML marker check and the rules file ownership check removed, each killed by its refusal test.

**Consequence.** Phase B, after card E8.18 merges, reconciles the skill with the real tools and makes its examples executable.
