---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.19
chapter: discussion
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp-install.ts
  - docs/decisions/0022-other-harnesses-through-mcp.md
supersedes: none
---

**What.** The installer can rewrite the server's launch identity (`--as`), which the hook guards from a model editing `.mcp.json` or `.codex/config.toml` directly.

**Why.** Card E8.20 will serve `mcp install` as an MCP tool, and the hook skips the server's own `mcp__engram__*` tools.

**Result.** Served as a tool, the installer would let an agent install an entry acting as another principal, or with authority widened, through the one path the hook does not see.

**Consequence.** Card E8.20's tool must take the session's own actor and refuse an `--as`, `--member` or `--level` other than its own; recorded for E8.20 and in ADR 0061's consequences.
