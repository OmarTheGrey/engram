---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/runner/test/b3.test.ts
  - packages/core/test/property/cedar.test.ts
  - packages/server/test/noninterference.test.ts
  - packages/cli/test/tui/reach.test.ts
  - packages/cli/test/tui/screens.test.ts
supersedes: none
---

**What.** The fix pass's whole runs met only time limits: core 2 tests (cedar), cli 2 (reach, screens), runner 1 (b3), `make test-invariants` 2 (noninterference on Postgres). Server, bench and the six small projects passed whole.

**Why.** Up to four suites ran at once. b3 is another matter: its Letta pass commits 474 turns through git, and each commit is slow on this machine tonight.

**Result.** Alone at unchanged limits every file passes but b3, which ran past its 300 seconds in every run alone, once in an empty temporary folder. The base commit's b3 timed out the same way, as did card GV34's. The replay of b3's own config (`b3-gatemem-plane`, Letta included) exits 0 with no new call, its files byte for byte those before the fix.

**Consequence.** b3 needs a quiet machine, or a Letta write of fewer git calls, a card of its own.
