---
date: 2026-12-14
author: claude-orchestrator
type: change
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/server/test/noninterference.test.ts
  - packages/server/test/noninterference-kit.ts
  - docs/decisions/0047-by-id-read-and-scope-list.md
  - "make test-invariants"
supersedes: none
---

**What.** Card GV31: the declared list (`packages/server/src/disclosure.ts`, 108 entries over the 85 routes after the two fix passes, 6 of them reached by no pair, 83 routes reaching a real answer); the option `responses.noninterference` (`engram serve --noninterference`), applied in `app.ts`; `EventView`; the fourteenth property of `make test-invariants`, with its kit, a planted leak and a structural test; `engram doctor --disclosure` and `engram_doctor`'s `disclosure`; every MCP tool classed, the whole-log ones refused or stripped under `engram mcp --noninterference`; the skill's loop; two withhold leaks fixed in core; ADR 0047's amendment.

**Why.** ADR 0073, decision 3: a property, not a list of tests.

**Result.** Pilot-run code edited: `packages/server/src/contract.ts`, `app.ts`, `workspace.ts`, `packages/core/src/plane/procedures.ts`, `portable.ts`. Registered bytes: the plan's rule 7, first case: the option is absent from every registered run and preset; `make api-check` adds only `EventView`; the 14 `RUNNER_FIXTURES` replays and `make bench BENCH=gatemem` made zero new calls; `h1-leakage.json` reproduces. No schema bump.

**Consequence.** Card GV9's level and category pairs join the kit as one hidden operation.
