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
  - packages/core/test/unit/twin/slots.test.ts
  - packages/core/test/property/slots.test.ts
  - packages/server/src/routes.ts
  - packages/mcp/src/agent/tools.ts
  - packages/cli/src/commands.ts
  - "make test-one T=packages/core/test/unit/twin/slots.test.ts"
supersedes: none
---

**What.** Card TW7: the keyed write `writeFact` (`packages/core/src/twin/slots.ts`), proposals on the profile's waiting entries, `POST /twin/facts`, `engram write --facet --key`, `twin_fact`, the skill, the TUI and the inspector.

**Why.** A changed preference piled up beside its predecessor.

**Result.** Acceptance (12 cases), property (2,000 runs deep) and surface tests pass. Pilot-run code edited: `packages/core/src/plane/write.ts` (`RecordAs` gets the note), `packages/core/src/index.ts`, `twin/`, `dogfood.ts` (rule list), `packages/server/src/routes.ts`, `contract.ts`. Registered bytes: none moved; rerun by their scripts, `h1-gatemem-reach` (9607555c), `h1-c4-verdict-agreement` (9335a677), `h1-redteam` (c1e73f53), `h1-crosswalk` (280706ea), `h1-policy-cases` (4421fd16), `h1-consent-gate` (3b0a06f4), `h1-secret-guard` (3a07bb48), `h3-erasure-receipt` (1c595a12), `h1-audit-report` (d5038406), `h1-drift-fixture` (579fa43d) and `h1-gate-mutation-audit` (842da604) match MANIFEST; the C7 snapshot test, `make test-invariants`, `make bench BENCH=gatemem` and the b6, l3, d2 and d3 fixture runs (0 new calls) pass; only `h1-leakage` moves.

**Consequence.** Cards TW8, TW9 and TW10 call `writeFact`.
