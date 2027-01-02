---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV54
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/adopt.ts
  - packages/core/src/plane/refused.ts
  - packages/server/test/refused-records.test.ts
  - packages/cli/test/refused.test.ts
supersedes: none
---

**What.** A store file the policy refuses is reported at every read of the store's owner, with its name, rule and reason, in a count of its own.

**Why.** It was told once and then counted as already in the log. Where a server's own pass met it first, no person was ever told.

**Result.** `engram read`, its JSON, the terminal interface, the inspector's full check, `memory_read` and `memory_get` say it. `engram serve`, `engram mcp` and `engram gateway` say on stderr how many and under which rules, when that changes; pi in its footer after a full check. The log still holds one deny. A colleague's answer is the same byte for byte.

**Consequence.** Marks say which event refused a record, so no file is read again for it.
