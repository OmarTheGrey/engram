---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tui/layout.ts
  - packages/cli/src/tui/screens/read.ts
  - packages/cli/test/tui/__frames__/memory-read-80x24-default.txt
supersedes: none
---

**What.** The terminal interface walked at 80, 120 and 200 columns, and what was cut off or ran together mended.

**Why.** The card asks for every screen used as a person would.

**Result.** How many items a read returned has its own row when the line is full. A long actor, scope or rule in Events ends in `...` and a space. `policy sha256` no longer runs into its value. The reason a read returned nothing is whole. The approval queue says which of its requests are on the screen. A long path in a field shows its end, and fields are twice as wide from 160 columns. A profile fact reads `expertise.releases: release engineering` and not as JSON. The item page's first line lost a stray `...`.

**Consequence.** Twenty frames changed, explained in the entry on goldens.
