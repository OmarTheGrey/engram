---
date: 2026-12-01
author: claude-agent
type: change
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - packages/server/test/operator-key.test.ts
supersedes: none
---

**What.** The shared opener loads the operator key named by `ENGRAM_OPERATOR_KEY` under shred (required, else a usage error naming the variable) or when the log holds a live wrapped key (required then too), passes it to the plane and the digest keyring, refuses a key the log's keys were rotated away from, and wraps the files store in the sealing wrapper.

**Why.** Every surface (CLI, serve, mcp, the hook, the pi package) opens its workspace there.

**Result.** 7 opener tests pass, among them a write sealed in the log and in the files store that reads back; the whole `@engram/server` project passes, 201 tests and 1 skipped. Six mutants killed, one per guard.

**Consequence.** The pi package and the CLI commands build on it.
