---
date: 2026-12-06
author: claude-orchestrator
type: change
card: TW40
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/test/property/delegation.test.ts
  - packages/core/test/unit/plane/consent-keyed.test.ts
  - research/results/MANIFEST.md
supersedes: none
---

**What.** Card TW40 rebased onto main at 49cb39cc (cards TW61 and TW5). Conflicts: `plane/write.ts` (judgeWrite takes TW61's floor, then the declared lookup; both read before the gate; the commit basis keeps its `consent` scopes beside TW61's note), the consistency counts (171 pairs, 68 agree, 79 refine) and the results register (regenerated). Card TW5's invariant now covers the consent acts; keyed facts and interview answers meet declared opt-outs.

**Why.** The coordinator's instruction of 2026-12-06.

**Result.** Pilot-run code edited: `plane/write.ts` (the merge only). Registered bytes: none moved. Rerun by their scripts at 92de9cb9: h1-gate-mutation-audit 1dca01a6 (main's), h1-consent-gate 3b0a06f4, h1-policy-cases 4421fd16, h3-erasure-receipt 1c595a12, h1-quint-trace-replay e57b83a4, h1-leakage 6b56d6ca, h3-erasure-residue d7ce3c0f, its shred row c8deecc7: each equal to MANIFEST. Fixture replays, zero new calls each: b6 (24 from cassettes), l3 (54), d2 (1), d3 (334), gatemem (20 and 24 judge).

**Consequence.** The dogfood report formats stay 8 and 9; its tests pass unchanged.
