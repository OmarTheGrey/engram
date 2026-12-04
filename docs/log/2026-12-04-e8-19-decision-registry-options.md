---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/registry.ts
  - packages/cli/test/mcp-install.test.ts
supersedes: none
---

**What.** `OPTIONS["mcp install"]` is every flag of `engram mcp` but its transport, its credentials and `--json`, plus the installer's own; `engram mcp`'s three opt-in tool flags moved into a shared `MCP_OFFERS` so both entries use the same objects.

**Why.** The registry test requires each handler to parse with an `OPTIONS` entry, and the installer carries each flag into the entry as given.

**Result.** A test keeps `OPTIONS["mcp install"]` equal to the carried flags and the installer's own, so a flag card E8.18 adds to `engram mcp` fails it until the install entry has it.

**Consequence.** At the rebase on E8.18, its new flags (`--tools`, `--authority`, `--toolsets`) join the install entry.
