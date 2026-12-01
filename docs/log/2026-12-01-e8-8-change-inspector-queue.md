---
date: 2026-12-01
author: claude-agent
type: change
card: E8.8
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/Queue.tsx
  - packages/ui/src/data.ts
  - test/e2e/approvals.e2e.test.ts
  - fixtures/workspaces/approvals/workload.json
supersedes: none
---

**What.** The inspector's queue at `#/queue`: each request's item (linked to its page), version, target, requester, route and approvers, expiry and state, with Approve, and Reject with a reason, for a pending one; the plane's decision and rule shown, then the queue read again. A new fixture workspace under a routed policy.

**Why.** The card's steps 1 and 4: the queue screen, filtered by what the viewer may read, which Plane.approvals already decides.

**Result.** `test/e2e/approvals.e2e.test.ts` in Chromium, 6 tests: the expired request shows as expired with its rule; Approve appends exactly one promote allow; Reject one retire under `engram/approval/refused` with the reason; an outsider sees no request; the key test below. Making Approve call refuse failed the promote test. `packages/ui/test/approvals.test.ts`, 5 tests below the browser.

**Consequence.** Only this card's e2e file and the inspector's other e2e files were run, not the whole layer.
