---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW11
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/withhold.ts
  - docs/decisions/0069-withhold-and-pause.md
supersedes: none
---

**What.** WeClone's four sensitivity levels (`public`, `normal`, `private`, `sensitive`) name what a withhold row holds back. Every level keeps the item from every reader but its owner; they differ in time and in whose act: `public` holds nothing back, so no row carries it; `normal` must end; `private`, the default, may; `sensitive` never ends, so no grant made before or after reaches the item, and only the person sets or lifts it.

**Why.** Card TW11's step 8 and ADR 0065's decision 2. In a person scope every other reader is a grantee or a member, so the levels cannot sensibly differ in audience; they differ in lifetime.

**Result.** "When unsure, take the higher level": no level is `private`; several rows give the highest. Source: xming521/WeClone at `ebea5e50` (AGPL-3.0), idea only, names and rule, no code.

**Consequence.** Card TW20 reads the same names for purposes.
