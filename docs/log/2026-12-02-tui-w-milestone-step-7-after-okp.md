---
date: 2026-12-02
author: claude-agent
type: milestone
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/reach.test.ts
  - packages/cli/test/tui/asks-destructive.test.ts
  - packages/cli/test/tui/__frames__/surface-doctor-80x24-default.txt
supersedes: none
---

**What.** The card's step 7, after card OKP merged (#214) and main was merged in: `PENDING` emptied, so the reach test's two operator-key rows run; rotate's and create's confirmations checked on their registry entries; erase rechecked.

**Why.** The rotate words were written before OKP merged, on a stand-in entry (`docs/log/2026-12-02-tui-w-decision-rotate-designed.md`).

**Result.** Both reach rows pass (23 of 23, none skipped). Rotate asks for the new key file typed from `--out` or `--to`, in either order, hint "once the key file is typed"; driven from the doctor screen's Rotate button, the dialog shows and nothing runs on escape. Create names "the new operator key" from `--out`. Erase keeps its words and person. OKP's two command markers removed. The doctor 80x24 frames gain OKP's buttons with the focus in view.

**Consequence.** No reach row skips.
