---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV53
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/cli/src/doctor.ts
  - packages/cli/test/tools.test.ts
  - packages/cli/test/guard-batch.test.ts
supersedes: none
---

**What.** `engram_doctor` over `--server` answered ok for a server committing under `normal`, which `engram doctor` on the same log gives as a warning. The one mode an agent needs to know of was reported as healthy, and a test pinned both answers. The independent review found it.

**Why.** The mode was read as a fact to name, not judged, and the status was written a second time in local.ts. When GET /viewer was refused or unreachable, the detail also said the server "does not state it", as if it had answered.

**Result.** One function in doctor.ts, `durabilityWords`, gives a mode's status and words to both. A refused or unanswered question is said as such. Tested through a running `engram serve` and `engram mcp --server`; red before.

**Consequence.** A check moved to another surface takes its verdict from the first, never a copy.
