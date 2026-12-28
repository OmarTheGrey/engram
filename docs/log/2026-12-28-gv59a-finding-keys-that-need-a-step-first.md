---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/spec/screens.ts
  - packages/perf/test/terminal.ts
  - packages/perf/test/page.ts
supersedes: none
---

**What.** Many keys and controls do nothing, or are not there, on the screen as it opens.

**Why.** The first list named a screen and a key, and nothing pressed them.

**Result.** Of the terminal's keys, 213 of 598 changed nothing and 15 buttons could not take the focus; 47 of 138 console controls were not on the page. Entries now carry the steps before: a list filled, a dialog opened, a choice made. Every one is pressed. What still changes nothing says why: a redraw, a run again over an unchanged log, or a key the table gives to every rich screen and this one has no use for. Five controls of the frozen products cannot be brought up by this world and say so.

**Consequence.** Card GV59e may ask whether keys that do nothing should be listed in the help.
