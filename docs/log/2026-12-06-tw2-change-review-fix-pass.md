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
  - docs/decisions/0042-verified-actors.md
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
  - docs/decisions/consistency.md
  - docs/tasks/backlog.md
  - docs/tasks/E2.21.md
supersedes: none
---

**What.** Card TW2's review fix pass closed the independent review's five findings.

**Why.** The review found nothing blocking; the orchestrating session asked for all five.

**Result.** 1: AM22, AM23 and AM24 say delegated authority over `--server` with credentials needs `ENGRAM_AUTHORITY_TOKEN`, else the default falls back to `model` (`docs/log/2026-12-06-tw2-finding-server-fallback.md`). 2: AM24 lists all thirteen authority routes of `ROUTE_ACTS`, `declareConsent` among them. 3: AM22 states the general rule: nothing that ever held model, compaction or external content takes a grant (`grantDefect`, `heldUntrustedRefusal`), so a delegated agent grants nothing it wrote. 4: the backlog cites `delegation.test.ts` lines 353, 508 and 1397 to 1407; c7 makes the grant tool unavailable; E2.21 gives both hashes. 5: every merged card's Status line has one form (`docs/log/2026-12-06-tw2-finding-status-sweep.md`). Pilot-run code edited: none. Registered bytes: none could move.

**Consequence.** None in code.
