---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.9b
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
  - packages/core/src/policy/evaluate.ts
supersedes: none
---

**What.** Review finding E99B-7: the owner restating a held item's content under the same id as a user write is not gated by the held-item rule; ADR 0049's amendment of 2026-12-02 says so in one sentence.

**Why.** A restatement is the owner's own word: provenance `user`, actor the owner, the alternative ADR 0049 names ("Keep ADR 0026 and tell people to restate"). The screen's rules that read every kind still hold it; a rule conditioned on the kind no longer reads it. The guarantee is about an acceptance, not every release.

**Result.** No code changed.

**Consequence.** Card E9.9c's scope stays the grant change, not restatements.
