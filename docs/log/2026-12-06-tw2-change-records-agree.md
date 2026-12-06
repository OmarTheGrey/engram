---
date: 2026-12-06
author: claude-orchestrator
type: change
card: TW2
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0034-grant-change-is-the-owners-governed-write.md
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
  - docs/decisions/0042-verified-actors.md
  - docs/decisions/consistency.md
  - docs/tasks/backlog.md
  - docs/tasks/E9.14.md
supersedes: none
---

**What.** Card TW2 corrected the stale statements it lists, each read again on main at `21f37396`: ADR 0034 decision 8, ADR 0049 decision 3 and ADR 0042 decision 4 amended (AM22 to AM24); consistency rows I4 and M5 judged again, pairs G24 and I11 added, the 0049 stale-wording bullet, the counts and the amendments table brought up to date; the backlog rows "Offboarding coverage" and "Offboarding on the served surfaces" narrowed with evidence; the Status lines of E9.9b, E9.9c, E9.10 to E9.16, E2.21, the fourteen merged Twin cards and TW44 (LD4) set to their pull requests.

**Why.** ADR 0060's delegated authority overtook them; the inventory (`docs/research/twin/01-current-state.md`, questions 5 and 6) named them.

**Result.** Documents only. Pilot-run code edited: none. Registered bytes: none could move (only `docs/` changed); `make lint-docs` and `uv run pytest research/tests -q` pass.

**Consequence.** The records say what main does.
