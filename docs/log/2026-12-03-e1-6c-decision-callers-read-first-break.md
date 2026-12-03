---
date: 2026-12-03
author: claude-agent
type: decision
card: E1.6c
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
  - packages/core/src/receipt.ts
  - packages/core/src/audit/report.ts
  - packages/bench/src/governance-faults/inject.ts
supersedes: none
---

**What.** Callers that need only an intact chain keep reading `first_break` (null when every check held); no new report field is added, and `first_break`'s doc comment now says it is the intact signal.

**Why.** Every caller was checked: `engram erase --receipt`'s precheck, `erasureReceipt` and `verifyErasureReceipt` (E9.14), `auditStatement` and `verifyAuditReport` (E9.15) and `writeCheckpoint` read `first_break`, never the verdict. The fault injection (X18) records the verdict of a check with no key pinned, FAILED or UNSIGNED under either rule. A new `intact` field would duplicate `first_break === null` and change `log verify --json`.

**Result.** No caller's code changes; their tests pass unchanged.

**Consequence.** A later caller that branches on OK must give the held checkpoint, as the ADR amendment says.
