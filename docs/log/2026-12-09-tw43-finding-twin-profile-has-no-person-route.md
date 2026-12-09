---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW43
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/pi-package/profiles/twin.yaml
  - packages/ui/test/workspace.ts
supersedes: none
---

**What.** Under the twin profile as it stands, Ask the person is refused (`engram/approval/off`): the profile has no `approval` block routing person scopes to their owner.

**Why.** The demonstration's step 5 sends a refused question to the person; on the twin profile alone it would be refused.

**Result.** The tests add the route at run time; the profile is not edited here.

**Consequence.** Card TW30, which edits the profile, should add the route.
