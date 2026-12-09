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
  - packages/cli/test/tui/screens.test.ts
  - test/e2e/twin-ask.e2e.test.ts
supersedes: none
---

**What.** The refusal is one layout on every surface: the same elements, lines and offer to ask the person, whatever its reason; Ask the person is offered on the refusal, and the terminal's button row offers it always, as the profile screen does.

**Why.** Unknown and denied must look the same on every screen, or the screen leaks what the route hides.

**Result.** Three checks hold it: the view's layouts equal but for the person, name and read; in Chromium the answer's HTML equal but for those; in the terminal `twin-ask-refused` and `twin-ask-unknown` equal byte for byte but for the name, with `person:kit` the same length as `person:sam` so no line wraps differently.

**Consequence.** A later change to the refusal's layout fails all three unless it is made for every reason alike.
