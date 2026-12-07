---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW12
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/grant-facet.ts
  - packages/core/test/unit/twin/grant-facet.test.ts
  - docs/decisions/0063-the-employee-twin.md
supersedes: none
---

**What.** A facet grant never covers a fact filed after it. The act grants only the planned ids, nothing is stored that names the facet, and the act's summary lists the facts it found that its plan did not (`not_planned`), never granting them. A new plan lists them for a new act of the owner's own, which the gate judges at that time.

**Why.** ADR 0063, decision 11 rules out a standing rule that shares future items, and the card's Decision says it is not built. A later fact may be the twin's guess or misfiled; it needs the same checks when it is shared.

**Result.** The acceptance test files a fact after the act and Sam does not read it; the property files one between plan and act, and it gets no grant event.

**Consequence.** None beyond the card.
