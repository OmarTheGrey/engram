---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.9c
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
  - docs/decisions/0034-grant-change-is-the-owners-governed-write.md
  - packages/core/src/oracle.ts
supersedes: none
---

**What.** The grant change is refused; the item is not returned to a candidate.

**Why.** ADR 0034 decision 4: a grant change changes the grants and the version only, never the status, and the lead-owned oracle's `grantChangeProblem` reads "a grant change changes only the grants and the version of an item that is active". Landing a candidate would break both and take the item out of its owner's reads. A refusal is one deny event naming the way through: write the item again with the grant (`Plane.write` holds it as a candidate), then a reviewer who does not own it promotes it, the path decision 5 already gives.

**Result.** Both paths agree on what matters: no grantee reads held content its owner alone released. A unit case pins it.

**Consequence.** If wrong, a sole-member person scope cannot share held content at all; that was already so for grant, then acceptance.
