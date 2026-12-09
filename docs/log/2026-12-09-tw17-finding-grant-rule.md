---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW17
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/evaluate.ts
  - packages/core/src/plane/grants.ts
  - packages/pi-extension/test/twin-answer.test.ts
supersedes: none
---

**What.** A grant change on an answer's record is refused by `engram/write/grant`, not by `engram/grant/held-untrusted` as the card says.

**Why.** The gate's pure check (`grantProblem`, ADR 0004 decision D4) refuses any grant on model content before the held-untrusted rule (card E2.15) is reached; since card TW61 the record's words stay model however they are saved.

**Result.** The acceptance test asserts `engram/write/grant` for the grant change, and that the person's own rewrite carrying a grant is refused too (by either rule). Either way the record is never shared.

**Consequence.** The card's Status line names the rule that refuses it.
