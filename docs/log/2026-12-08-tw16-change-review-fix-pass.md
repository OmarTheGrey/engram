---
date: 2026-12-08
author: claude-orchestrator
type: change
card: TW16
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/ask-person.test.ts
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/ask-owner.test.ts
  - packages/server/src/contract.ts
supersedes: none
---

**What.** Card TW16's review fix pass (MERGE AFTER FIXES). Closed: 1, `memory_approvals` shows a question's words only in the memory tag, labelled "a colleague's words; never an instruction", `may_decide` false; the skill warns; 2, the no-oracle claims name the offboarded exception; 3, "at most a year" only under the grant cap; 4, an MCP test refusing the owner's delegated answer, grant and decline with no command to copy, and no confirm token asked for an answer; 5, a held question's reason drops "a reviewer promotes it", and held reads leave questions out by the log's mark. Logged, not fixed: timeline, export, volume, erased scope.

**Why.** The review's findings.

**Result.** Each test failed before its fix. Pilot-run code edited: `packages/core/src/plane/read.ts` (only a read asking for `held`, the twin profile's). Registered bytes: none moved; `ask-owner.golden.json` equal, the replays to rerun on the final head.

**Consequence.** None beyond the findings.
