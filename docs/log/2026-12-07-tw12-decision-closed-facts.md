---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: TW12
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/grant-facet.ts
  - packages/core/test/unit/twin/grant-facet-cases.test.ts
  - packages/cli/test/grants-facet.test.ts
supersedes: none
---

**What.** A facet grant shares the facet as it stands at the plan's time. A fact closed then (its `valid_to` at or before the time, such as the title "engineer" a keyed write replaced with "staff engineer") is left out of the plan and the act unless the request asks for closed facts (`include_closed`, `--include-closed`); then each is marked "(closed <valid_to>)" in every plan text, the CLI's, the MCP tool's and the terminal form's. Candidates stay listed, refused by their rule, as the acceptance test requires.

**Why.** The review's probe: the first build granted the replaced title beside the current one, sharing a value the person had already corrected.

**Result.** By default only the current title is granted; with the switch both, the closed one marked; the two plans have different codes.

**Consequence.** None beyond the card.
