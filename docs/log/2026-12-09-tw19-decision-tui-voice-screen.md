---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW19
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/tui/screens/voice.ts
  - packages/view/src/voice.ts
  - docs/design/screens/voice.ansi
supersedes: none
---

**What.** The TUI's Voice screen (`engram twin voice`, from the profile's Voice button) shows the voice, its lines, the lock and a notice; l locks or unlocks and e marks seen, each its plain command asked first; b labels a draft typed on the screen, written to a temporary file removed after. The words for the lock, the style mark and its gaps live in `@engram/view`, shared by the CLI, the inspector and the TUI.

**Why.** The review asked for a real screen. Reading the voice runs without the confirmation, since `twin voice` names its act as a word the form cannot see, and the spec's `writes` is the strictest.

**Result.** Tested by `packages/cli/test/tui/voice.test.ts`; screenshot `voice` in `docs/design/screens/`.

**Consequence.** None beyond this card.
