---
date: 2026-12-03
author: claude-agent
type: failure
card: E1.6c
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/frames-surfaces.test.ts
  - packages/cli/src/tui/screens/data.ts
supersedes: none
---

**What.** A sentence added to the Verify the log screen's closing paragraph moved sixteen frame goldens and, at 80x24, scrolled the Held checkpoints field off the screen ("2 more above").

**Why.** The paragraph wraps to one more line at 80 columns, and the screen scrolls to keep the result in view.

**Result.** Seen in the diff of `vitest run packages/cli/test/tui/frames-surfaces.test.ts -u` before committing; the goldens were restored and the sentence dropped, leaving eight goldens changed in their status line only.

**Consequence.** The decision entry on the TUI's wording records the choice.
