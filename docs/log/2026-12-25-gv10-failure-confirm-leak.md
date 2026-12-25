---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/confirm.ts
  - packages/core/src/plane/withheld.ts
  - packages/core/test/unit/policy/clearance.test.ts
supersedes: none
---

**What.** The review's probe P1: under a policy that sets clearance, a member of team:platform not cleared for health who called Plane.confirm or Plane.checkConfirm on a health item there got `engram/confirm/owner`, naming the owner, with `scope_to` team:platform; a missing id got `engram/confirm/unknown` and null. POST /twin/confirm and the MCP tool twin_confirm passed it on.

**Why.** Confirm's `subjectOf` called `unlessHeld` without the policy, an optional argument, so it judged withholds alone; the builder's finding entry said every caller passed it.

**Result.** A unit test compared the hidden id with a missing one and failed; `subjectOf` now takes the policy, and the policy became a required argument of `unlessHeld` and `withholdLookup`, so the compiler names any caller that forgets it. The test passes; the finding entry is corrected.

**Consequence.** An optional policy argument on a disclosure check is a trap; none is left.
