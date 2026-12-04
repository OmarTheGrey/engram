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

**What.** Without `--as`, the entry acts as `person:<the OS user name>` (USER, USERNAME or LOGNAME, lowercased, other characters replaced), with `--member` that scope; with `--root` and no `--owner`, a person actor owns the folder.

**Why.** No human step: the person installing is the person whose memory it is, and `engram mcp` refuses a files store without an owner (found by the e2e case).

**Result.** The report says the actor was a default; no name in the environment is a usage error naming `--as`; a non-person actor with `--root` and no `--owner` is refused. Source stays `model` (ADR 0004 D4).

**Consequence.** If wrong, a person passes `--as` and `--owner`; nothing else changes.
