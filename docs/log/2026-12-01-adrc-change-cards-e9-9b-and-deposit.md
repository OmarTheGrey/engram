---
date: 2026-12-01
author: claude-agent
type: change
card: ADRC
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/tasks/E9.9b.md
  - docs/tasks/DEPOSIT.md
  - docs/tasks/backlog.md
supersedes: none
---

**What.** Card ADRC's findings F1 and F5 became card files: E9.9b (an owner's acceptance of a screen-held item with a live grant needs an independent reviewer) and DEPOSIT (the Zenodo deposit procedure and the sha256-checked fetch script ADR 0036 requires).

**Why.** The orchestrating session asked for both on 2026-12-01: F1 is a leak of flagged content to a grantee, and F5 blocks every pilot's reproduction from a clone.

**Result.** Each card is in the format of `docs/tasks/X22.md`, test first, with its acceptance command; DEPOSIT must merge before card PC5's pull request. Their backlog rows now name the cards. No code changed.

**Consequence.** Both can be assigned; neither moves a registered config or result.
