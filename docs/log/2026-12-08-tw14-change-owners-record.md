---
date: 2026-12-08
author: claude-orchestrator
type: change
card: TW14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/disclosures.ts
  - packages/core/src/visible.ts
  - packages/core/test/unit/plane/disclosures.test.ts
  - packages/server/test/twin-disclosures.test.ts
  - test/e2e/disclosures.e2e.test.ts
  - make test-one T=packages/core/test/unit/plane/disclosures.test.ts
supersedes: none
---

**What.** ADR 0063 decision 10 built: `disclosures` in core, a pure projection of reads through the owner's grants and asks of the owner's twin; `readShownToOwner` in `visible.ts`; `verificationOf` beside TW4's projection; `POST /twin/disclosures`; `engram twin disclosures`; the MCP tool `twin_disclosures`; the skill's loop; the inspector's page "Who was told" and an item page's panel; a TUI profile button; leak probes on every surface; the delegation route table.

**Why.** An owner could not see that a colleague read a granted item (gap G2).

**Result.** Core test 13 of 13; route 4, view 5, CLI 4, MCP 4, UI 2, e2e 5. No event kind, table, migration or option added.

Pilot-run code edited: `packages/core/src/visible.ts` (one export added), `packages/core/src/plane/attestations.ts`, `packages/core/src/index.ts`, `packages/server/src/routes.ts`, `packages/server/src/contract.ts`.

Registered bytes: no read-path file changed; `visible-events.test.ts`, `make test-invariants` and the model-parity snapshot pass unchanged; none moved.

**Consequence.** Card TW17 fills `twinAnswerEntries`.
