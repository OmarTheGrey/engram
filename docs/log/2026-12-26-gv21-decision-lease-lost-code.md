---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV21
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/app.ts
  - packages/server/src/contract.ts
  - packages/server/test/errors.test.ts
  - packages/mcp/src/agent/kit.ts
supersedes: docs/log/2026-12-25-gv21-decision-log-unavailable-step.md
---

**What.** A served call whose log cannot answer is a 503 with one of two codes: `log_unavailable`, the database connection lost, and `lease_lost`, another server took the writer lease. Both messages speak of the step in progress alone and say that earlier steps may have been committed. A guard still answers an empty context for the first, counted as `unavailable`.

**Why.** One code served both, so a client could not tell them apart but by the message's words. The next call mends a lost connection; no call through that server mends a lost lease.

**Result.** The MCP `next:` lines, the OpenAPI document and the run book follow the codes.

**Consequence.** Card GV25's fault of a lost connection asserts `log_unavailable`, its deposed server `lease_lost`.
