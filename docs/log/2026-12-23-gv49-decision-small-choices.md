---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/guard-stats.ts
  - packages/core/src/policy/withhold.ts
  - packages/core/src/crypto/digest-key.ts
  - packages/core/src/log/projection-verify.ts
  - packages/cli/scripts/tui-screens.ts
supersedes: none
---

**What.** (1) `GuardReport.released` and `complete` are removed, not used. (2) A rebuilt withhold row has no `agent` field rather than a guessed false. (3) The digest refill's later passes read the rows the events since name, with no new index. (4) The projection check runs in one log transaction, its copy in memory. (5) The doctor screen's key id is a stand-in, as `tui-video` writes digests.

**Why.** Each is the smallest change that closes its point without a migration, an option or a test-only path in shipped code.

**Result.** Each has its test; the registered presets decide as before.

**Consequence.** The projection check takes memory of the order of the log's size, as its header says.
