---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW10
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - test/e2e/twin.e2e.test.ts
  - packages/cli/test/tui/twin.test.ts
supersedes: none
---

**What.** The acceptance tests' first draft, committed failing, had five slips found while building: the e2e counted the profile's own read events as the act's; it used `window` in a file Node's types check; the TUI case gave no store folder, which `engram write` needs; it expected `--facet` before `--content`, though the form writes flags in the registry's order; and its line picker only moved down.

**Why.** Each was an assumption about the code made before the screens existed.

**Result.** Each was fixed in the test, not in the screens: reads are filtered out of an act's events, the hash is set by a string `evaluate`, dana's files store is seeded, the argument vector is the registry's, and the picker goes to the top first. What each test asserts of the plane is unchanged.

**Consequence.** None.
