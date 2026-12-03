---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.17
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/knowledge-landings.test.ts
  - packages/core/test/unit/dogfood-knowledge.test.ts
supersedes: none
---

**What.** The fix pass's first `make lint` failed twice: biome on the formatting of one new case, then `tsc` on the property test (its counters typed as an open record, so each read was possibly undefined, and the flipped promotion's literal not assignable to the item type).

**Why.** Vitest runs without a type check, and the formatter had not been run over the file after its last edit.

**Result.** Formatted; the counters are a record over a fixed key list and the literal is typed. `make lint` then passed ("Success: no issues found in 122 source files"); the two test files pass, 38 tests.

**Consequence.** Nothing else.
