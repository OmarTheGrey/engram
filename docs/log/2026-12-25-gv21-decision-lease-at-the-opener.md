---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV21
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - packages/cli/src/serve.ts
  - packages/cli/src/mcp.ts
  - packages/cli/test/lease.test.ts
supersedes: none
---

**What.** The lease is taken by the shared opener, `openWorkspace`, when given its new `lease` option, rather than in `listen.ts`; `engram serve` and `engram mcp --http` pass it, every other command and research handle does not. Its holder is the surface and its process id (`engram serve pid 4242`), never a host name or a person; it is let go when the workspace closes, and taking it appends no event.

**Why.** The opener is where the log is opened and its handle wrapped (attestation, chain, digest key), so the fenced handle sits under all of them; `listen.ts` only binds a port. A host name can name a person (AGENTS.md rule 12).

**Result.** A second `engram serve` is refused at open naming the first; the next takes epoch 2 once it stops; a local `engram write` beside the server still writes.

**Consequence.** Card GV36's gateway, when built, passes the same option.
