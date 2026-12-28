---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/scan.ts
  - packages/perf/src/spec/processes.ts
  - packages/perf/README.md
supersedes: none
---

**What.** The scans missed work whose spelling they did not know.

**Why.** They matched one form each: `setInterval` by its bare name, handlers and not middleware, and nothing of what opening a log does.

**Result.** They now read an interval under any object, a clock's `every`, a file watch and a timeout that sets itself again; the servers' middleware; the MCP server's own handlers; and each of the 25 calls inside the workspace's `open`, among them the writer lease, the chain, the keys and the durability mode, which every command and server pays. A new option of a command stops the list until someone says whether it is another path. A helper under another name, a new field of a body and a dependency's own work are still not seen.

**Consequence.** Part f looks for those.
