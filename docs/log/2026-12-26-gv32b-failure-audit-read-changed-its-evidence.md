---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/commands.ts
  - packages/server/src/workspace.ts
  - packages/cli/test/policy-history.test.ts
supersedes: none
---

**What.** The review found that `engram policy history` under a `--policy` other than the server's appended a policy change in the auditor's name, moved the head and then reported the auditor's own policy as the one in force. `engram events` and every other listing did the same, against their help.

**Why.** Every plane command shared one governed open. The test always passed the matching policy.

**Result.** The opener takes `record: false`, set for each plane command whose registry entry writes nothing; the log and its heads stay as they are. A test runs all of them under another policy and fails for a new one left out. It also found that `export` declared it writes nothing while appending its read event; its entry now answers audit.

**Consequence.** Any command that appends still records the change, before its own event.
