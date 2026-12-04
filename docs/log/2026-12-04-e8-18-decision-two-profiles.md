---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/server.ts
  - packages/mcp/test/c7-tools.snapshot.json
supersedes: none
---

**What.** Two profiles: `createMcpServer({ tools })` defaults to `c7`, byte for byte origin/main's four tools; `engram mcp` defaults to `agent`, whose definitions are its own, reusing the four names with superset parameters.

**Why.** D13 binds C7's four definitions, which reach the runner's prompts; C7 is run by no hypothesis, so the CLI's default may change while the library's keeps every existing test's meaning.

**Result.** A snapshot of `toolList()` taken from origin/main before any change; a test holds both listings to it, and a mutated c7 description fails it.

**Consequence.** packages/tag and packages/pi-extension are untouched; the harness fixtures now get the agent profile.
