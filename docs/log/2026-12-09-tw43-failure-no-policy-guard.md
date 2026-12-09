---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW43
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/tui/no-policy.test.ts
  - packages/view/src/twin-ask.ts
  - packages/cli/src/twin-label.ts
supersedes: none
---

**What.** The CLI project's run failed the TUI's no-policy guard three times: the view held the admitting rule's words under the name `admitted`, it called `JSON.stringify` on an item's content, and the terminal's labelling module, under `src/tui`, handed the route's answer on through a cast that loses its type.

**Why.** The guard allows decision text only as drawn text and walks `packages/view` and `src/tui`.

**Result.** The words come from the grant alone (no grant means membership in the client's schema), so no admitting rule is read; content goes through the view's `contentText`; the labelling module moved to `packages/cli/src/twin-label.ts`, which `engram twin ask` uses too. The guard passes unchanged.

**Consequence.** None for other screens.
