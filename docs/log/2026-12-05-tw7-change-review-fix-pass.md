---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW7
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/test/unit/twin/slots-review.test.ts
  - packages/core/src/plane/write.ts
  - packages/core/src/plane/promote.ts
  - packages/mcp/src/agent/tools.ts
  - packages/cli/src/commands.ts
  - "make test-one T=packages/core/test/unit/twin/slots-review.test.ts"
supersedes: none
---

**What.** Card TW7's review fix pass closes all twelve findings: (1) the slot rechecked under the log's lock; (2) owner acceptance of an update refused, answered proposals retired; (3) no future-dated fact but the person's; (4) the import actor's slot; (5) a restated guess unchanged, a correction recorded; (6) unchanged a success; (7) plain review reasons; (8) superseded counting allowed ends; (9) ADR 0005's wording; (10) the grantee's reading; (11) budgets, skill; (12) these entries.

**Why.** The review.

**Result.** Pilot-run code edited: `plane/write.ts` (`PlannedWrite.recheck`), `plane/promote.ts`, `portable.ts`, `dogfood.ts`, `twin/`, the server contract. Registered bytes: none moved; after the rebase onto 37f4ab63 the eleven rows were rerun by their scripts and match MANIFEST (gatemem-reach 9607555c, c4-verdict-agreement 9335a677, redteam c1e73f53, crosswalk 280706ea, policy-cases 4421fd16, consent-gate 3b0a06f4, secret-guard 3a07bb48, erasure-receipt 1c595a12, audit-report d5038406, drift-fixture 579fa43d, gate-mutation-audit 842da604); the gatemem bench and four fixture replays make 0 new calls.

**Consequence.** None open.
