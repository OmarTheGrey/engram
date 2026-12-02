---
date: 2026-12-02
author: claude-agent
type: change
card: RDV
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - README.md
  - research/configs/claims.json
  - docs/research/claims.md
  - docs/tasks/backlog.md
supersedes: none
---

**What.** The review's 3 blockers, 6 majors, 15 minors and 9 nits are fixed in README.md, claims.json and PR.md, or backlogged where they are outside this card.

**Why.** The review found feature sentences that were false or stronger than the ledger. Most were carried over from the old README, AGENTS.md or the ledger.

**Result.** Fixed: the Apalache depth-4 vacuity; invariants on SQLite, the ninth also on Postgres (also in `invariants-hold`); when log verify says OK (also in the `tamper-evident-log` limit); grants read-only; injection lint opt-in; policy diff's limits; retain sweeps ttl and budgets only; identities taken as given; replay outcomes unverified; doctor's expected warning; the stand-in digests; README.md back on `deterministic`. Backlogged: AGENTS.md's stale `--line` note (N4). No tier moved; `make claims-ledger CHECK=1` current.

**Consequence.** The README says no more than the code and ledger support.
