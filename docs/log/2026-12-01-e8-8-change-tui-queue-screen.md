---
date: 2026-12-01
author: claude-agent
type: change
card: E8.8
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tui/screens/review.ts
  - packages/cli/test/tui/approvals.test.ts
  - packages/cli/test/tui/frames-memory.test.ts
  - packages/cli/test/tui/__frames__/memory-review-120x40-default.txt
supersedes: none
---

**What.** The TUI's queue: `review list` lists each request's state, item, version, target, approvers and expiry; `a` approves the selected one and `x` refuses it with the reason typed, each its plain command through the confirmation. `A` on Promote opens it; the palette names all three commands.

**Why.** The addendum asks for a screen for a new kind of answer, reachable from the palette and a relevant screen, with Home left as it is.

**Result.** `approvals.test.ts`: the keys from Promote run review list, approve, list, reject, list, each argv carrying the request's item, target and version, and the same lines run plain exit 0 in order; mutating the version out failed it. Frames at 80x24 and 120x40 in four themes for the queue and a decided queue; the palette, Promote and MCP form frames moved for the added entries. `no-policy.test.ts` passes unchanged.

**Consequence.** Home's rows are unchanged.
