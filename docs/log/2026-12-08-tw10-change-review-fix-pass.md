---
date: 2026-12-08
author: claude-orchestrator
type: change
card: TW10
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/tui/screens/twin.ts
  - packages/view/src/twin.ts
  - packages/ui/src/TwinProfile.tsx
  - packages/cli/src/tui/forms.ts
  - packages/cli/test/tui/twin.test.ts
  - test/e2e/twin.e2e.test.ts
  - docs/design/screens/twin.png
supersedes: none
---

**What.** Card TW10's review fix pass closed:
- 1: every plane word the terminal screen draws goes through `oneLine`; a grantee's name holding a title sequence no longer sets the terminal's title.
- 2: the retire folder is made after yes and removed after the write; the leftover `engram-tui-retire-*` folders of earlier runs were deleted.
- 3: both screens refuse a retire whose fresh read is not the version shown (`retireOf`).
- 4: no act on a profile read as of another time, on either screen; the terminal now passes its time field (`forms.ts`).
- 5: the lineage limit, logged.
Also: an e2e release, the whole reason wrapped, a window off by one, a retaken `twin.png`.

**Why.** The independent review.

**Result.** Each test failed before its fix. Pilot-run code edited: none.

**Consequence.** None.
