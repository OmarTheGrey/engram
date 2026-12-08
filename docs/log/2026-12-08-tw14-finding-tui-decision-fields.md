---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/tui/no-policy.test.ts
  - packages/view/src/disclosures.ts
supersedes: none
---

**What.** The terminal interface's no-policy test walks `@engram/view`'s source too, and refuses any branch on a decision field (`reason`, `policy_id`, `admitted_by`): `admittedText` compared `admitted_by` with `===`, and a `switch` on it was refused as well.

**Why.** The rule keeps policy out of every surface's source (AGENTS.md rule 1): a decision's words may only be drawn as text.

**Result.** `admittedText` branches on whether the item carries a grant and draws `admitted_by` as text ("by membership of role:x"); the test passes (8 of 8). Branching on `grant_now`, `kind` and `outcome`, which are not decision fields, is allowed.

**Consequence.** A later view of the record must keep to drawing those fields.
