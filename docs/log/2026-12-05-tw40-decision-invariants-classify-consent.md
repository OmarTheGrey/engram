---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW40
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/property/invariants.test.ts
  - packages/core/src/oracle.ts
  - packages/core/test/property/consent.test.ts
supersedes: none
---

**What.** The lead-owned invariants file classifies the three new Plane methods in `planeSurfaceLeaksNothing`: an outsider's `consent` answers as for a scope holding none, its `withdrawConsent` as for an unknown id naming no scope, its `declareConsent` for another scope names none. The oracle gains `declaredConsentForbids`, read by the same rule as the policy's opt-outs; `consentForbids` is unchanged in behaviour.

**Why.** The file fails on an unclassified method by design, and consent's property runs must judge declared opt-outs or they judge less than the plane.

**Result.** A third property in `consent.test.ts`, seed `consent-declared`, draws declarations and withdrawals beside writes; the two earlier properties draw as before. Needs a second reviewer, as the convention asks.

**Consequence.** None for invariant 2's draws.
