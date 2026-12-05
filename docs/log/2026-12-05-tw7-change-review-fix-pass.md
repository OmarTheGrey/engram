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

**What.** Card TW7's review fix pass closes all twelve findings: (1) the slot checked again under the log's lock, stale writes planned again; (2) owner acceptance of an update refused, answered proposals retired; (3) no future-dated fact but the person's, her write ending any guess; (4) the import actor's slot; (5) a restated guess unchanged, a correction recording it; (6) unchanged a success; (7) plain review reasons; (8) superseded counting allowed ends; (9) ADR 0005's wording; (10) the grantee's reading documented; (11) budgets and the skill; (12) these entries.

**Why.** The independent review.

**Result.** Pilot-run code edited: `plane/write.ts` (`PlannedWrite.recheck`), `plane/promote.ts`, `portable.ts`, `dogfood.ts`, `twin/`, the server contract. Registered bytes: see the gates' entry.

**Consequence.** None open.
