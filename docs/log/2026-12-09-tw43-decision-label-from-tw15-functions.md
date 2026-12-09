---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW43
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/view/src/twin-ask.ts
  - packages/ui/src/twin-label.ts
  - packages/cli/src/twin-label.ts
  - packages/view/test/package.test.ts
supersedes: none
---

**What.** The label, stamp and trust words come from card TW15's own functions in `@engram/tag`, injected by each surface into `@engram/view` as a `TwinLabelling`. Every surface prefers a labelled `answer` the route carries, through the view's `twinAnswerOf`: the screens through `twinAskView`, `twin_ask` and `engram twin ask` directly.

**Why.** The card said to stop if the route carried no label; the round 3 addendum overrode it: use TW15's functions, never change the route (card TW17 owns it). `@engram/view` imports only the client's types, so the functions are handed in. `packages/ui` and `packages/cli` gain `@engram/tag`, `packages/mcp` gains `@engram/view`.

**Result.** No surface composes a label; `twinAnswerOf` throws on a missing label or one not bound to its answer (read, path, person, asker, cited ids), and each surface says why.

**Consequence.** When TW17's route carries `answer`, every surface shows it unchanged.
