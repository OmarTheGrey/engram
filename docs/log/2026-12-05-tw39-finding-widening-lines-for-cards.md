---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW39
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/diff.ts
  - docs/tasks/TW8.md
  - docs/tasks/TW20.md
  - docs/tasks/TW28.md
  - docs/tasks/TW42.md
supersedes: none
---

**What.** `ceilingWidenings` ignored the four options, so it would have failed open once a card lifted a refusal. Each now has a rule.

**Why.** The review of 2026-12-05; TW8's file list omits `policy/diff.ts`.

**Result.** These are the lines each card should gain:

- TW8, Files: add `packages/core/src/policy/diff.ts`. Step: its ADR confirms or changes "delegated confirmation on above a ceiling without it widens".
- TW20: its ADR confirms that adding a purpose, losing a forbid level or entry, or raising a reach widens. A purpose with no reach ranks above `sensitive`. It decides whether a dropped block's forbid widens.
- TW28: its ADR confirms that a new completer or a longer redirect widens, an absent `redirect_days` in a present block counting as 30.
- TW42: its ADR confirms that removing the check or raising the threshold widens.

**Consequence.** A card that changes a direction edits the rule and its tests.
