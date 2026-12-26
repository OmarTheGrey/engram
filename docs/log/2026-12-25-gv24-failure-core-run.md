---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/invariants.test.ts
  - packages/core/test/property/delegation.test.ts
  - packages/core/test/property/view-as.test.ts
supersedes: none
---

**What.** Two full core runs each found one real failure: invariant 1 lists every method of the plane and `viewAs` was not in it, and the delegation suite calls every content route and `POST /guard/view-as` had no call. The CLI's run found a third: neither new MCP tool was classed under `--noninterference` (packages/cli/src/tools/noninterference.ts). The rest were timeouts under other agents' load, and a cleanup hook closing databases the view-as property had left open.

**Why.** The card's own tests passed; those lists exist so that no method, route or tool goes unprobed.

**Result.** `viewAs` is listed there and probed as an outsider viewing the secret's owner, and has a property of its own in `make test-invariants`. The route is called there with a delegate key. The property closes its databases as it goes. Each timed-out file passes alone.

**Consequence.** A new method, route or tool starts at those lists.
