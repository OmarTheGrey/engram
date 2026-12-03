---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.17
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/dogfood-knowledge.test.ts
  - Makefile
supersedes: none
---

**What.** The first `make lint` failed at `tsc`: TS18048, `narrow` is possibly undefined, in the new test file.

**Why.** `violations.by_rule` is optional in the report's type, since it is present only with the landings option; vitest runs without a type check, so the test passed before the lint saw it.

**Result.** The test reads it with `?.`; `make lint` then passed (biome, both `tsc` projects, ruff, mypy: "Success: no issues found in 122 source files").

**Consequence.** Nothing else; the assertion is unchanged.
