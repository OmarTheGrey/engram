---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW39
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/schema.ts
  - packages/core/src/policy/options.ts
  - packages/core/src/policy/load.ts
  - packages/core/src/policy/diff.ts
  - packages/core/test/unit/policy/load-options.test.ts
  - packages/runner/test/conditions.test.ts
  - "make test-one T=packages/core/test/unit/policy/load-options.test.ts"
supersedes: none
---

**What.** For card TW39, the policy gains `confirmation` (TW8), `purposes` (TW20), `offboarding` (TW28) and `procedures.person_content` (TW42), optional and without defaults, under ADR 0002's decision D2; four rows of `NOT_BUILT_YET` refuse every present value, naming the card. The loader checks the purposes block; the diff's keyed tree holds the blocks; YAML 1.1's quoting hint covers `confirmation` and `purposes`.

**Why.** Four Twin cards read an option, and rule 5 keeps the schema to one pull request.

**Result.** `load-options.test.ts`: 110 passed, 71 of them failing before the change. Strict, medium, permissive, twin and knowledge parse to their pinned sha256; C3's and C4's policy text to the sha256 pinned on main. Pilot-run code edited: `schema.ts`, `policy/options.ts`, `policy/load.ts`, `policy/diff.ts`. Registered bytes: see `2026-12-05-tw39-finding-guard-reruns.md`; none moved.

**Consequence.** Each consuming card deletes its row and test row.
