---
date: 2026-12-03
author: claude-agent
type: change
card: E9.9c
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/tasks/backlog.md
  - docs/decisions/0034-grant-change-is-the-owners-governed-write.md
  - docs/decisions/consistency.md
  - docs/log/2026-12-03-e9-9c-change-grant-after-acceptance.md
  - "make test-invariants"
supersedes: none
---

**What.** The review fix pass of card E9.9c: findings E99C-1 to E99C-6, and main merged at #218 (FLAKE).

**Why.** Review `review-e9-9c.md`: one important finding (an untested reading) and five minor ones.

**Result.** E99C-1 and E99C-2: two unit cases (15 of 15) and the fifth run's clean first version; its guards saw 42 refusals, 50 grants on unheld items, 18 after a release, 6 removals, 22 refusals after a clean first version. E99C-3 and E99C-2: ADR 0049's amendment states the policy in force and that every live grant counts. E99C-4: the backlog row has three cells. E99C-5: the change entry names the co-member's view as the seventh case. E99C-6: a dated note under ADR 0034 and its consistency.md row name `engram/grant/held-review` and `engram/grant/held-untrusted`.

**Consequence.** None beyond the entries named.
