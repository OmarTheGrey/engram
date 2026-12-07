---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW11
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/tui/screens/withhold.ts
  - packages/cli/test/tui/withhold.test.ts
  - packages/cli/test/tui/reach.test.ts
supersedes: none
---

**What.** The terminal interface gains a "What is held back" screen (`engram withhold list`), reached from the policy screen's Held back button beside card TW40's What is not recorded; `w` withholds the item or facet typed, `x` releases the selected row, `p` pauses and `u` resumes, each the plain command through the router's confirmation.

**Why.** Home is full at 120x40, so the five commands are `home: false` and the reach test requires a path to each. The fullest version makes the feature visible; the profile screen's withhold action stays card TW10's.

**Result.** The screen test drives all four acts and replays their command lines plain with the same exit codes. No inspector page: card TW10 brings withholding to the inspector's profile.

**Consequence.** Palette, policy-screen frames, `docs/design/screens` and the TUI video regenerated.
