---
date: 2026-12-08
author: claude-agent
type: change
card: TW42
chapter: implementation
pillar: distill
hypothesis: none
evidence:
  - packages/core/src/distill/person-content.ts
  - packages/core/test/unit/distill/person-content.test.ts
  - packages/core/test/unit/plane/promote-replay.test.ts
  - "make test-one T=packages/core/test/unit/distill/person-content.test.ts"
  - "make run CONFIG=research/configs/d3-validate-fixture.json"
supersedes: none
---

**What.** Card TW42 builds `procedures.person_content`: a procedural candidate of a person scope holding another item of that scope at or above the threshold is refused at admission, one deny event under `engram/promote/person-content`.

**Why.** A distilled procedure can carry its person's content out of the plane as a skill file (ADR 0063, decision 12).

**Result.** 13 unit and 15 plane tests pass. Pilot-run code edited: `packages/core/src/policy/promotion.ts`, `plane/promote.ts`, `policy/options.ts`, `policy/cedar.ts` (a comment) and `oracle.ts`. With the option absent nothing is gathered or judged: D3's fixture replays with 0 new calls and every status as expected, and `research/results/h5-procedure-scan.json` reproduces at sha256 0ac54282, as MANIFEST records. No frozen mutant's line was edited.

**Consequence.** The option is absent from every preset, profile and config; turning it on is a deployment's choice.
