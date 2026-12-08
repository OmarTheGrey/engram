---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW16
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/ask.ts
  - packages/core/src/plane/approvals.ts
  - packages/core/test/property/delegation.test.ts
  - docs/decisions/0065-the-employee-twin-reopened.md
supersedes: none
---

**What.** Answering, granting for and declining a question are the person's own acts: refused to any source but user (`engram/ask/source`) and to any delegated act (`engram/ask/delegated`), in core, with the route on the authority side so a delegate key or the MCP header reaches core stated.

**Why.** The card's Risks paragraph let a delegated agent answer, as ADR 0060 decision 4 allows governance. The orchestrating session overrode it (2026-12-08) and kept the override after the review: the question is an outsider's text in front of an agent that may change grants (finding 1), an answer is the person's word, and a grant shares their item.

**Result.** ADR 0065 gains an eighth act; generator 7 of the delegation invariant and a vacuity case hold it; `packages/server/test/ask-person.test.ts` probes a delegate key and the header.

**Consequence.** Over MCP an agent sees questions but cannot answer them.
