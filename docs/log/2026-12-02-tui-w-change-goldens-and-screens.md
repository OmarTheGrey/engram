---
date: 2026-12-02
author: claude-agent
type: change
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/__frames__/
  - docs/design/screens/index.md
  - make tui-screens
supersedes: none
---

**What.** Frame goldens updated on purpose, each diff read first: home, help and palette at both sizes and four themes (Home's rows), and surface-log-verify and its attestation variant (the new Checkpoint the log button). `make tui-screens` refreshed 13 screens in `docs/design/screens`.

**Why.** Home's set and the log verify screen's buttons changed.

**Result.** 36 frames updated, 8 added (`confirm-remove`). At 80x24 the log verify screen now scrolls one field above its buttons. Six screenshots (actor, doctor, grants, item, line, mcp) were stale from cards merged after their last refresh and changed only by those cards' work. `screens.test.ts` passes on the committed bytes.

**Consequence.** Nothing else in `docs/design/screens` is out of date.
