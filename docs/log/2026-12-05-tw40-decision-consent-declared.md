---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW40
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0052-consent-declaration-and-topic-matching.md
  - packages/core/src/policy/consent.ts
  - packages/server/src/routes.ts
supersedes: none
---

**What.** ADR 0052's amendment: a person declares opt-outs of their own scope on a surface, kept in a side table. Declaring is a governance act an agent under delegated authority may make for its person (route `acts: authority`, attested as delegated); withdrawing is the person's only (route `acts: content`, so a delegate's call is the model's and refused). Decided by the orchestrating session under the lead's instructions.

**Why.** An opt-out only narrows what is recorded; lifting one widens it, and the restraint on an agent is not the agent's to lift.

**Result.** A refusal names `declared opt-out <id>` and its shape, never the topic's words, which live only in the row erased at offboarding. Rejected: topic words in events, which would outlive erasure, and a delegate's withdrawal, which ends its own Incognito.

**Consequence.** A fifth act an agent cannot finish alone; a later policy option may open it.
