---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW43
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/view/src/twin-ask.ts
  - packages/ui/src/TwinAsk.tsx
  - packages/cli/src/tui/screens/twin-ask.ts
  - test/e2e/twin-ask.e2e.test.ts
  - packages/cli/test/tui/screens.test.ts
  - packages/mcp/test/twin-ask.test.ts
supersedes: none
---

**What.** Card TW43 built: `@engram/view`'s `twinAskView`; the inspector's Ask a twin at `#/ask`; the terminal's Ask a twin screen for `engram twin ask`; card TW15's label, stamp and trust on `twin_ask` and `engram twin ask`; Ask the person from the refusal (card TW16); `clean` drops bidirectional controls; `offersAt` sends `twin ask --at`.

**Why.** The plan's section 3, step 4: a colleague asks a twin and sees cited items under the AI label, or one refusal.

**Result.** Pilot-run code edited: none (no pilot config imports `view`, `ui`, `cli` or `mcp`). Registered bytes: none moved. `research/results/h1-leakage.json` rerun by its script (the leakage suites cover `twin_ask` and `engram twin ask`, whose answers changed) to a scratch file: sha256 `7d0ad0e2...344e`, equal to its MANIFEST row; no route or tool added; the other screens' goldens unchanged (`screens.test.ts`).

**Consequence.** Card TW17's route change and prose land without a screen change.
