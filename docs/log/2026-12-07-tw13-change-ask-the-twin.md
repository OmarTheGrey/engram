---
date: 2026-12-07
author: claude-orchestrator
type: change
card: TW13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/twin.ts
  - packages/core/test/unit/plane/twin.test.ts
  - packages/core/test/property/twin-ask.test.ts
  - packages/server/test/twin-ask.test.ts
  - "make test-invariants"
supersedes: none
---

**What.** Card TW13 built, rebased onto main at 29e8f5db: `twinEvidence` (one `Plane.read` as the asker, `ReadWithin.admitted`), `POST /twin/ask`, `twin_ask`, `engram twin ask`, the profile screen's Ask button, the skill's loop, leak probes, the delegation route table, ADR XXXX, ADR 0047's amendment.

**Why.** ADR 0063 decisions 6 to 8.

**Result.** Pilot-run code edited: `packages/core/src/plane/read.ts`, `read-reason.ts`, `plane.ts`, `index.ts`; `packages/server/src/routes.ts`, `contract.ts`, `openapi.ts`. Registered bytes: none moved. `make bench BENCH=gatemem` (20 calls, 24 judge, 0 new) and every `RUNNER_FIXTURES` replay with zero new calls; rerun by their scripts, each equal to MANIFEST: h1-gatemem-reach, h1-mem-inv-admission, h2-longmemeval-ttl, h1-redteam, h1-gate-mutation-audit, h1-quint-trace-replay, h3-erasure-residue and its shred row, h1-consent-gate, h1-policy-cases, h3-erasure-receipt, h1-audit-report. Only `h1-leakage.json` moved, as the card names.

**Consequence.** Cards TW14 to TW17 and TW43 build on it.
