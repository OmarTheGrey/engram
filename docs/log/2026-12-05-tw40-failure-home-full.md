---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW40
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/tui/keys.test.ts
  - packages/cli/src/tui/screens/events.ts
  - packages/cli/test/tui/reach.test.ts
  - biome.json
supersedes: none
---

**What.** The terminal screen first went on Home with a letter, and Home then no longer fit 120x40 (`keys.test.ts`).

**Why.** Card TUI-W settled Home's set; card TW21's two rows had used the last room.

**Result.** The screen is reached from the policy screen's button "What is not recorded", as policy test and diff are, and the palette names it; the reach test drives each path. Two further slips met: the acceptance test's helper had a type error, fixed in the test's own commit before any implementation; and a probe of bare `engram consent` failed the TUI's command lookup, so the probes name `consent list`. And the formatter rewrote the golden of main's bytes once; it is restored from the test's first commit and kept out of biome's files.

**Consequence.** Home is full; a later screen joins another's.
