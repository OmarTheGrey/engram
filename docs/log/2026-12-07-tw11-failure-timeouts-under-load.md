---
date: 2026-12-07
author: claude-orchestrator
type: failure
card: TW11
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/parity.test.ts
  - packages/cli/test/setup.test.ts
  - research/scripts/leakage.py
supersedes: none
---

**What.** With other builders' suites and this card's reproduction rows running on the same machine, eight CLI tests hit vitest's 30-second timeout (`test/parity.test.ts`'s probe actors and positive control, three cases of `test/setup.test.ts`, one of the pin checks), and one run of the leak suite's script recorded `suite_passed: false`.

**Why.** Load: each case drives the CLI hundreds of times, and card TW11 adds 36 probes per actor.

**Result.** Run alone, `test/parity.test.ts` and `test/setup.test.ts` pass (62 of 62); the CLI project then passed whole (1,615 tests) and `make test-e2e` passed (114). The leak row was regenerated with nothing else running.

**Consequence.** Logged once, as the coordinator asked; no test was changed for it.
