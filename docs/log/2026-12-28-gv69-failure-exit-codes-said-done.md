---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV69
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
  - packages/cli/src/tools/workspace.ts
  - packages/cli/test/mcp-cli-tools.test.ts
supersedes: none
---

**What.** `engram erase` ended with 0, and `memory_erase` with ok, when scopes were not swept. Both also did so when the store had failed to delete an item, which was then not erased at all; that is older than the card.

**Why.** The report said it in words, and the code asked only about the receipt, the reclaim and the ingest cache. Before the card an unlisted scope ended with 1, since the call failed, so the first build made it worse.

**Result.** The report's `unfinished` lists what another run does: items not erased, scopes not swept, records not deleted by the sweep or not put back. Either surface fails on it and says to run again.

**Consequence.** A script that erased over a failing store now sees 1 where it saw 0. A record the store refuses for good still ends with 0: no run would change it.
