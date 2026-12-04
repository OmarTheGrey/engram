---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/cli/src/tools/workspace.ts
supersedes: none
---

**What.** `POST /audit/export` counts only the events its caller may see (the caller is the viewer, so no oracle); the whole log's report stays the CLI's, which the audit tool runs as `engram audit export` with viewer `whole_log`, as the authority actor, on the log file.

**Why.** A served route answers for its credential's actor (ADR 0042): counts of events the caller may not see would tell it what RD1 hides. The whole log is an operator's report on the machine holding the log.

**Result.** An agent gets both reports, each verifying OK with `engram_audit_verify` (tests); `whole_log` is refused under `--authority model`.

**Consequence.** Over `--server` an agent's whole-log report needs the log file on its machine.
