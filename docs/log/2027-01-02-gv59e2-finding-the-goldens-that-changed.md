---
date: 2027-01-02
author: claude-orchestrator
type: finding
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/tui/__frames__/memory-read-80x24-default.txt
  - packages/cli/test/tui/__frames__/memory-events-120x40-default.txt
  - docs/design/screens/read-80col.ansi
supersedes: none
---

**What.** Each golden line that changed, the same in the four colour modes.

**Why.** No golden changes without its reason.

**Result.** `memory-read`, 80 and 120 columns: row 3 is two rows, the decision and the counts, which were cut (`0 fil...`, `under ...`); the lanes have one blank row fewer and the reversed row is one lower. `memory-events`, both: row 10's scope `person:dana to team:lan` ends `to team:...`. `memory-review-decided`, 80: row 2 gains `; 2 to 3 shown`. Screens: `read-80col` as above; `item` row 7 without its stray `...`; `voice` row 14, a long draft cut in the middle; `doctor` gains the line `store stamps` of card GV59d3, not redrawn then. The recording `tui-video.svg` holds the same rows.

**Consequence.** No golden of condition C7, the runner or the registered tag changed.
