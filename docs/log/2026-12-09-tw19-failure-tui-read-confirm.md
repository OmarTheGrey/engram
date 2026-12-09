---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/tui/screens/voice.ts
  - packages/cli/test/tui/voice.test.ts
supersedes: none
---

**What.** The Voice screen's first test failed: opening it asked to confirm a write before it would read the voice, and labelling ran without the workspace flags.

**Why.** The screen read through the router's `act`, which asks whenever the spec's `writes` says state; `twin voice` gives the strictest answer since the act is a word. The label's command line was built without the form's flags.

**Result.** The read runs as its plain command without asking; the label carries the form's flags. The test passes.

**Consequence.** None.
