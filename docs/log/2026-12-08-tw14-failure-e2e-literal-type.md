---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - test/e2e/disclosures.e2e.test.ts
  - make lint
supersedes: none
---

**What.** `make lint` failed once on the card's layer 6 test: `tsc` refused the test's item builder, whose `schema_version: 1` widened to `number` where `Plane.write` takes the literal `1`.

**Why.** The e2e tests run under vitest, which strips types, so the test passed while the whole-repository typecheck failed; the per-package typechecks run earlier did not cover `test/e2e`.

**Result.** The field became `1 as const`; `make lint` passes (biome, `tsc` on the repository and the inspector, ruff, mypy).

**Consequence.** None.
