---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/console/Shell.tsx
  - test/e2e/govern-review.e2e.test.ts
supersedes: none
---

**What.** The command palette lost the keyboard. After Tab, Escape no longer closed it; the selected option left the view as the arrow keys went down; and closing it left the focus nowhere.

**Why.** Its keys were handled by the search box alone, so once the focus left the box nothing listened. The test opened it, typed and pressed Enter, and never tabbed.

**Result.** The dialog listens wherever the focus is and keeps Tab inside. The selected option is scrolled into view. Closing gives the focus back to what had it, and choosing a page moves it to that page.

**Consequence.** A dialog added by a later card takes the same three checks.
