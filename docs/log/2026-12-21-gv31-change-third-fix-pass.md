---
date: 2026-12-21
author: claude-orchestrator
type: change
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/noninterference-kit.ts
  - packages/server/test/noninterference.test.ts
  - packages/server/src/disclosure.ts
  - packages/core/src/policy/person-acts.ts
  - docs/decisions/0047-by-id-read-and-scope-list.md
supersedes: none
---

**What.** The third review's five findings, all closed: unexercised selectors (nine setups, two selector tests), kept entries held whole (constraints), loose patterns (pinned grammars), false statements (GET /viewer's signal, each consumer tested), one MCP class over stdio (all five). Found on the way and fixed: delegated plans naming a seq (worded by id under the option), the audit statement on shredding logs, left-out reasons, statement notes on the head. GV23's guard statistics refused. Nothing left open.

**Why.** Each review found a path the pairs never reached.

**Result.** Pilot-run code edited: `packages/core/src/audit/report.ts`, `plane.ts`, `plane/consent.ts`, `plane/hold.ts`, `plane/person-acts.ts`, `plane/withhold.ts`, `policy/consent.ts`, `policy/person-acts.ts`, `policy/withhold.ts`; `packages/server/src/contract.ts`, `routes.ts`, `workspace.ts`. Registered bytes: the option is absent from strict, medium and permissive, whose decisions are unchanged; the 14 fixture replays and the GateMem bench made zero new calls, predictions unchanged.

**Consequence.** A fourth review.
