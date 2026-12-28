---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/spec/routes.ts
  - packages/perf/src/spec/processes.ts
  - packages/perf/src/spec/tools.ts
supersedes: none
---

**What.** The first list had no entry for several guards and tool calls that cost differently.

**Why.** A variant is written by hand, so a scan does not miss it aloud. The review listed them.

**Result.** Added: a guard batched with seven others, by a key on its first use, by a key known already, by a signed token, by the store's own search, under non-interference and with its decision exported. For the hooks: PowerShell, an edit, a write, a patch, and a write that is blocked. For MCP: ping, a session over HTTP, and one over a running server. For a server: a stop with work in flight. For the terminal: typing, the wheel, a click and a resize.

**Consequence.** The README names the lists that stay by hand, for part f to audit.
