---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW10
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - scripts/check-log.ts
  - docs/log/2026-12-08-tw10-change-profile-screen.md
  - docs/log/2026-12-08-tw10-decision-readers-and-acts.md
supersedes: none
---

**What.** `make lint-docs` failed on its first run for this card: the change entry's body had 167 words and the readers decision's 153, over the limit of 150.

**Why.** Both were written before the gate was run, each listing every route by name.

**Result.** Both were shortened in their own commit, before the branch was handed over; nothing they say was dropped but a repeated list of links and one sentence of reasoning. The gate passes.

**Consequence.** None.
