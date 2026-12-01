---
date: 2026-12-01
author: claude-agent
type: change
card: E9.13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/crypto/sealed.ts
  - packages/core/test/unit/crypto/seal-review.test.ts
  - packages/adapters/test/files/sealed.test.ts
supersedes: none
---

**What.** Review finding E9.13-1 (blocker) fixed: a stored body is sealed when a mark only the plane sets says so (`_sealed` on an item, `_sealed_evidence` on a lint event), never by its content's prefix; a marked body that does not open reads as `[sealed content that does not open]` and never throws.

**Why.** Content beginning with `engram:sealed:v1:` from any writer made reads and offboarding throw on a handle with a key provider.

**Result.** Tests: that content in a team and a person scope, a procedure, a promotion into a team, a copy of a real sealed body on a redacting handle, and the files store all read and offboard as written; a body edited in the database reads as the marker while every other item reads.

**Consequence.** The strict schema keeps the marks out of every writer's reach; offboarding rewrites the stored body, so the marks and the chain's skeleton survive.
