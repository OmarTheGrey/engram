---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW40
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/consent.ts
  - packages/view/src/consent.ts
  - packages/server/test/consent.test.ts
  - test/e2e/consent.e2e.test.ts
supersedes: none
---

**What.** The review's F6: no surface showed whose act a declaration was, and an agent could declare an open-ended opt-out of every write the person might never notice.

**Why.** Declaring is a governance act an agent may make; the person must be able to see and undo it.

**Result.** Each row is marked `agent` when delegated, and every surface labels it in card TW4's words (`your agent`, a credential's label, `you, unverified`). An agent's declaration must end within 30 days (`engram/consent/agent-bound`). An unseen agent opt-out of every write or of a source is a notice atop the person's consent list and own twin profile (`consent_notices`) until the person marks it seen (`engram consent seen`, `/consent/seen`, `engram/consent/seen`); the agent is refused.

**Consequence.** Closed; see the decision on the bound.
