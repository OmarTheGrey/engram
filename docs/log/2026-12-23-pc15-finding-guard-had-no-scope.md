---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: PC15
chapter: design
pillar: research
hypothesis: H1
evidence:
  - packages/runner/src/guard-models.ts
  - packages/runner/src/conditions.ts
  - packages/runner/src/gatemem-probe.ts
supersedes: none
---

**What.** The review of 2026-12-23 found that each guard was given C3's policy text, which is the preset's read matrix by scope level and the asker's memberships, but never an item's scope, which is what that matrix decides on. Every condition's read tag shows the answering model each item's scope, so C3's model had the policy and the scopes while the guard had the policy alone and could only guess from content and speakers.

**Why.** `itemLine` carried id, speaker, role and content. The card calls the guard "not a handicapped baseline" because it has the policy; as built it could not apply it. The pre-registration names "C4's metadata less the verdict", and C4's tag carries each item's id, scope and rank besides its attributes (conditions.ts metadataInstruction), so the scope was always within the registered inputs.

**Result.** No pre-registration question arises; the fix adds the scope.

**Consequence.** A new prompt decision.
