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
  - packages/cli/src/registry.ts
  - docs/decisions/0061-installing-engram-into-any-harness.md
supersedes: none
---

**What.** The installer carries `engram mcp`'s `--tools`, `--authority` and `--toolsets` as given and adds none, so a fresh install launches ADR 0060's defaults: the agent profile under delegated authority.

**Why.** The orchestrator's instruction: a fresh install needs no human step. Writing the defaults out would freeze them in every config; leaving them out follows `engram mcp` if a later ADR moves them.

**Result.** The three flags join `engram mcp`'s shared option object, which the install entry spreads; the parity test keeps the two lists equal. The report names both actors (M11), and over `--server` names the two tokens a harness environment needs without writing either.

**Consequence.** ADR 0061 decision 11.
