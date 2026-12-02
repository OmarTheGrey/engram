---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.9b
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
  - packages/core/src/policy/promotion.ts
supersedes: none
---

**What.** Review finding E99B-4: under an approval route naming only `owner` for the person scope, a held item with a live grant can be released by nobody, and that stays so.

**Why.** The owner is refused by the held-item rule and any other member by the route (`engram/approval/route`), so the request waits until it expires or the owner removes the grant. Nothing leaks; a reason naming the route would add a branch for a policy no registered preset holds.

**Result.** One sentence in ADR 0049's amendment of 2026-12-02: failing closed is intended, and the remedy is removing the grant or a route that names a reviewer. No code changed.

**Consequence.** If a team writes such a route, the refusal's wording is a small follow-up.
