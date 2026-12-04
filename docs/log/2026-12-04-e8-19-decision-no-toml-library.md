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

**What.** Codex's TOML is edited without a library: the installer writes only its own `[mcp_servers.engram]` table, marked by a comment, and refuses any other definition of the server.

**Why.** Rule 11 prefers no new dependency, and a library that parses and reserialises would rewrite the person's formatting and comments.

**Result.** A line scanner tracks multi-line strings, arrays and inline tables, finds headers outside strings, and refuses a file it cannot read; seven refusal cases pass, and Python's `tomllib` reads the written table back exactly (quotes, backslashes and DEL escaped). The fixture's unmarked table is refused with the table printed.

**Consequence.** If Codex config grows shapes the scanner refuses, the person pastes the printed table; the installer never guesses.
