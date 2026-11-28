---
date: 2026-11-28
author: claude-agent
type: change
card: E2.15
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/test/unit/plane/provenance-holds.test.ts
supersedes: none
---

**What.** Plane.write caps every `import`-sourced write (not adoption, which has its own cap) at the least trusted of the kind the item claims, the kind the plane holds for its id and `import`.

**Why.** Card E2.15 (b), card E9.8's finding: a credential held at `import` replaced the per-row cap the CLI and the server route applied.

**Result.** A row claiming model is recorded model, one claiming user import; an import key's rewrite of an agent's model item stays model; a model row aimed at the role is refused as model. Mutation check: disabling the cap fails 3 of 11 tests in the new file.

**Consequence.** The oracle's `effectiveKind` follows (its own entry).
