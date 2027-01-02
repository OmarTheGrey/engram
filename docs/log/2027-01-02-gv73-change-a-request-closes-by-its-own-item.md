---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV73
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/approvals.ts
  - packages/core/src/plane/request-events.ts
  - packages/core/test/unit/plane/foreign-close.test.ts
  - packages/mcp/test/foreign-close.test.ts
supersedes: none
---

**What.** A request is closed by an event of its own item, or by the promotion that made that item's new version. Naming the item in a lineage closes nothing.

**Why.** Seen first through the plane, HTTP and MCP: an outsider accepted an item of their own that named a colleague's held one, and the colleague's request read as denied, its approver no longer offered it.

**Result.** The promotion is told by the item's retirement, which the plane alone words. All three surfaces now leave the request waiting. The tenth invariant draws the outsider, and fails on the code before.

**Consequence.** A log where this happened shows the request again at the next answer. ADR 0053 is amended.
