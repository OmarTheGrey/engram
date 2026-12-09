---
date: 2026-12-08
author: claude-orchestrator
type: change
card: TW10
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/view/src/twin.ts
  - packages/view/test/twin.test.ts
  - packages/ui/src/TwinProfile.tsx
  - packages/ui/test/twin-profile.test.ts
  - packages/cli/src/tui/screens/twin.ts
  - packages/cli/test/tui/twin.test.ts
  - test/e2e/twin.e2e.test.ts
  - fixtures/workspaces/twin/profile.json
  - docs/design/screens/twin.png
  - "make test-e2e"
supersedes: none
---

**What.** For card TW10, the twin profile screen on both surfaces: the inspector's `#/twin` and `#/twin/<person>` and the terminal interface's `twin profile`, both drawn from `@engram/view`'s `twinScreen`. Each line shows its standing, source and readers (`POST /who-can-read/item`), and the audience is summed. The person corrects (`POST /twin/facts`), retires (`POST /items`, the next version retired), confirms a guess (`POST /twin/confirm`) and withholds or releases (`POST /withhold`, `/withhold/release`), each asked first and decided by the plane, the screen read again after. No route, contract, MCP tool or CLI command is added.

**Why.** G6: no profile view existed, and the inspector wrote no item.

**Result.** The e2e, TUI, view and UI tests pass. Pilot-run code edited: none. Registered bytes: no MANIFEST row, config or fixture a pilot reads is touched (checked by grep); no route, so `h1-leakage` does not move.

**Consequence.** Card TW12 may add a line act.
