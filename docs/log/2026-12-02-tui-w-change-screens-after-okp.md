---
date: 2026-12-02
author: claude-agent
type: change
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/design/screens/doctor.ansi
  - docs/design/screens/line.ansi
  - make tui-screens
supersedes: none
---

**What.** `make tui-screens` after main's merge refreshed two screenshots: doctor (OKP's two buttons and its operator key check row) and line (the menu now numbers 43 commands, OKP's two among them).

**Why.** Card OKP changed both screens; this card's earlier rule (`docs/log/2026-12-02-tui-w-finding-doctor-screenshot-key.md`) keeps the doctor files when only the random digest key id moves, and here the content moved too.

**Result.** The doctor screenshot carries a new random key id beside the real change, as that finding says it will until the screenshot workspace seeds it. The other 26 screens are byte for byte as committed; `screens.test.ts` passes.

**Consequence.** The offered commands are 43 since OKP; the design map's table lists all of them.
