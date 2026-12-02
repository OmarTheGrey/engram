---
date: 2026-12-02
author: claude-agent
type: change
card: TUI-W
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/design/tui.md
  - packages/cli/test/tui/reach.test.ts
supersedes: docs/log/2026-12-02-tui-w-change-design-map.md
---

**What.** Restates the design map entry with the right count: the table in `docs/design/tui.md` lists all 41 offered commands (the registry's 42 less `tui` itself), and card OKP's two.

**Why.** Review finding TUI-W-6: the superseded entry said 39.

**Result.** 41 is 25 Home rows plus 16 paths from screens in `reach.test.ts`, whose coverage test asserts the sum equals the commands offered; line mode's menu numbers them 1 to 41 (`docs/design/screens/line.ansi`).

**Consequence.** Nothing else; the design document's table was right.
