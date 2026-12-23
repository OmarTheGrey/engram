---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV9
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/schema.ts
  - packages/cli/src/import/bundle.ts
supersedes: none
---

**What.** Zod 4.6.7 throws ".omit() cannot be used on object schemas containing refinements" when `omit` or `pick` is called on a refined strict object, and its JSON Schema export drops every refinement. A refined discriminated union keeps `options`.

**Why.** Card GV9's version rule is a refinement on MemoryItem and MemoryEvent; the server contract and the bundle reader omitted fields of MemoryEvent.

**Result.** Those callers take `MemoryEventFields`; the refinements are restated as JSON Schema through `toJSONSchema`'s `override`.

**Consequence.** A later refinement on a contract whose fields another contract omits needs the same split.