---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW61
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/test/unit/policy/trust-registered.test.ts
supersedes: none
---

**What.** The first build moved preset strict's digest in `trust-registered.test.ts`, which pins every registered decision byte for byte.

**Why.** The floor was applied a second time to the decided item whatever the decision. In step `r1-import` the import cap's second judgement puts back the attested `import`, the gate denies it in the team scope, and the floor appended its note to that deny's reason: no decision changed, only the reason's bytes.

**Result.** The second application reads the floor only when the write is allowed, since a denied write records nothing. Strict's, medium's and permissive's workloads are now byte for byte as with the floor off (compared by a temporary dump, removed), and the digests match.

**Consequence.** The digest test did its job; no registered result moved.
